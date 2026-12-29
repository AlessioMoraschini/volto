"""A program inside a pseudo terminal, standard library only: ConPTY on Windows, pty on macOS and Linux."""
import os, subprocess, sys, threading

if os.name == "nt":
    import ctypes as C
    from ctypes import wintypes as W

    K = C.WinDLL("kernel32", use_last_error=True)

    class Coord(C.Structure):
        _fields_ = [("X", C.c_short), ("Y", C.c_short)]

    class StartupInfo(C.Structure):
        _fields_ = [("cb", W.DWORD), ("lpReserved", W.LPWSTR), ("lpDesktop", W.LPWSTR), ("lpTitle", W.LPWSTR), ("dwX", W.DWORD), ("dwY", W.DWORD),
                    ("dwXSize", W.DWORD), ("dwYSize", W.DWORD), ("dwXCountChars", W.DWORD), ("dwYCountChars", W.DWORD), ("dwFillAttribute", W.DWORD),
                    ("dwFlags", W.DWORD), ("wShowWindow", W.WORD), ("cbReserved2", W.WORD), ("lpReserved2", C.c_void_p),
                    ("hStdInput", W.HANDLE), ("hStdOutput", W.HANDLE), ("hStdError", W.HANDLE)]

    class StartupInfoEx(C.Structure):
        _fields_ = [("StartupInfo", StartupInfo), ("lpAttributeList", C.c_void_p)]

    class ProcessInfo(C.Structure):
        _fields_ = [("hProcess", W.HANDLE), ("hThread", W.HANDLE), ("dwProcessId", W.DWORD), ("dwThreadId", W.DWORD)]

    def api(name, res, *args):
        f = getattr(K, name)
        f.restype, f.argtypes = res, args
        return f

    PH, PD = C.POINTER(W.HANDLE), C.POINTER(W.DWORD)
    CreatePipe = api("CreatePipe", W.BOOL, PH, PH, C.c_void_p, W.DWORD)
    CreatePseudoConsole = api("CreatePseudoConsole", C.c_long, Coord, W.HANDLE, W.HANDLE, W.DWORD, PH)
    ResizePseudoConsole = api("ResizePseudoConsole", C.c_long, W.HANDLE, Coord)
    ClosePseudoConsole = api("ClosePseudoConsole", None, W.HANDLE)
    InitAttributes = api("InitializeProcThreadAttributeList", W.BOOL, C.c_void_p, W.DWORD, W.DWORD, C.POINTER(C.c_size_t))
    UpdateAttribute = api("UpdateProcThreadAttribute", W.BOOL, C.c_void_p, W.DWORD, C.c_size_t, C.c_void_p, C.c_size_t, C.c_void_p, C.c_void_p)
    CreateProcess = api("CreateProcessW", W.BOOL, W.LPCWSTR, W.LPWSTR, C.c_void_p, C.c_void_p, W.BOOL, W.DWORD, C.c_void_p, W.LPCWSTR, C.c_void_p, C.POINTER(ProcessInfo))
    ReadFile = api("ReadFile", W.BOOL, W.HANDLE, C.c_void_p, W.DWORD, PD, C.c_void_p)
    WriteFile = api("WriteFile", W.BOOL, W.HANDLE, C.c_char_p, W.DWORD, PD, C.c_void_p)
    WaitForSingleObject = api("WaitForSingleObject", W.DWORD, W.HANDLE, W.DWORD)
    CloseHandle = api("CloseHandle", W.BOOL, W.HANDLE)

    def check(ok):
        if not ok:
            raise C.WinError(C.get_last_error())

    class Pty:
        def __init__(self, args, cwd, env, cols, rows):
            child_in, self.inp, self.out, child_out, self.con = (W.HANDLE() for _ in range(5))
            check(CreatePipe(C.byref(child_in), C.byref(self.inp), None, 0))
            check(CreatePipe(C.byref(self.out), C.byref(child_out), None, 0))
            code = CreatePseudoConsole(Coord(cols, rows), child_in, child_out, 0, C.byref(self.con))
            CloseHandle(child_in)
            CloseHandle(child_out)
            if code < 0:
                raise OSError(f"CreatePseudoConsole failed: {code & 0xffffffff:#x}")
            size = C.c_size_t()
            InitAttributes(None, 1, 0, C.byref(size))
            self.attrs = C.create_string_buffer(size.value)
            check(InitAttributes(self.attrs, 1, 0, C.byref(size)))
            check(UpdateAttribute(self.attrs, 0, 0x00020016, self.con, C.sizeof(W.HANDLE), None, None))
            si = StartupInfoEx()
            si.StartupInfo.cb = C.sizeof(si)
            si.StartupInfo.dwFlags = 0x100           # null std handles: the child must use the pseudo console, not ours
            si.lpAttributeList = C.addressof(self.attrs)
            block = C.create_unicode_buffer("\0".join(f"{k}={v}" for k, v in sorted(env.items(), key=lambda e: e[0].upper())) + "\0\0")
            pi, line = ProcessInfo(), C.create_unicode_buffer(subprocess.list2cmdline(args))
            check(CreateProcess(None, line, None, None, False, 0x00080000 | 0x00000400, block, cwd, C.byref(si), C.byref(pi)))
            CloseHandle(pi.hThread)
            self.proc, self.lock, self.closed = pi.hProcess, threading.Lock(), False
            threading.Thread(target=self._wait, daemon=True).start()

        def _wait(self):
            WaitForSingleObject(self.proc, 0xFFFFFFFF)
            self.close()

        def read(self):
            buf, n = C.create_string_buffer(65536), W.DWORD()
            return buf.raw[:n.value] if ReadFile(self.out, buf, 65536, C.byref(n), None) else b""

        def write(self, data):
            n = W.DWORD()
            while data and not self.closed and WriteFile(self.inp, data, len(data), C.byref(n), None):
                data = data[n.value:]

        def resize(self, cols, rows):
            with self.lock:
                if not self.closed:
                    ResizePseudoConsole(self.con, Coord(cols, rows))

        def close(self):                              # ends the child and lets read() reach the end
            with self.lock:
                if self.closed:
                    return
                self.closed = True
            ClosePseudoConsole(self.con)
            CloseHandle(self.inp)
else:
    import fcntl, pty, signal, struct, termios

    class Pty:
        def __init__(self, args, cwd, env, cols, rows):
            self.fd, slave = pty.openpty()
            self.resize(cols, rows)
            # A tiny helper takes the terminal as its own and then becomes the program: no fork from a threaded server.
            self.p = subprocess.Popen([sys.executable, os.path.abspath(__file__), *args], stdin=slave, stdout=slave, stderr=slave, cwd=cwd, env=env, start_new_session=True)
            os.close(slave)

        def read(self):
            try:
                return os.read(self.fd, 65536)
            except OSError:
                return b""

        def write(self, data):
            try:
                while data:
                    data = data[os.write(self.fd, data):]
            except OSError:
                pass

        def resize(self, cols, rows):
            fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

        def close(self):
            try:
                os.killpg(self.p.pid, signal.SIGHUP)
            except OSError:
                pass

    if __name__ == "__main__":
        fcntl.ioctl(0, termios.TIOCSCTTY, 0)
        os.execvp(sys.argv[1], sys.argv[1:])
