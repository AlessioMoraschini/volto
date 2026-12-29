"""Loudness of what Claude Code is playing, so the lips move with the real voice. Windows only, standard library only.

It reads one number, the output volume meter of the claude process. It never touches the microphone or the sound itself.
"""
import ctypes
import os
import sys
import time
import uuid

CLSID_ENUMERATOR = "BCDE0395-E52F-467C-8E3D-C4579291692E"
IID_ENUMERATOR = "A95664D2-9614-4F35-A746-DE8DB63617E6"
IID_MANAGER2 = "77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"
IID_CONTROL2 = "BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"
IID_METER = "C02216F6-8C67-4B5B-9D00-D008E73E0064"
RENDER, ACTIVE, ALL_CONTEXTS = 0, 1, 23


def guid(text):
    return ctypes.create_string_buffer(uuid.UUID(text).bytes_le, 16)


def call(obj, index, *args):
    """Calls a COM method by its place in the interface; raises OSError on failure."""
    table = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    kinds = [ctypes.c_void_p if isinstance(a, (ctypes.Array, type(None))) or type(a).__name__ == "CArgObject" else type(a) for a in args]
    return ctypes.WINFUNCTYPE(ctypes.HRESULT, ctypes.c_void_p, *kinds)(table[index])(obj, *args)


def get(obj, index, *args, kind=ctypes.c_void_p):
    out = kind()
    call(obj, index, *args, ctypes.byref(out))
    return out if kind is ctypes.c_void_p else out.value


def release(obj):
    table = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    ctypes.WINFUNCTYPE(ctypes.c_ulong, ctypes.c_void_p)(table[2])(obj)


def program(pid):
    k = ctypes.windll.kernel32
    k.OpenProcess.restype = ctypes.c_void_p
    handle = ctypes.c_void_p(k.OpenProcess(0x1000, False, pid))
    if not handle:
        return ""
    name, size = ctypes.create_unicode_buffer(1024), ctypes.c_ulong(1024)
    k.QueryFullProcessImageNameW(handle, 0, name, ctypes.byref(size))
    k.CloseHandle(handle)
    return os.path.basename(name.value).lower()


class Meter:
    """Use it from one thread only."""

    def __init__(self):
        ole = ctypes.windll.ole32
        ole.CoInitializeEx(None, 0)
        self.root, self.meters, self.next = ctypes.c_void_p(), [], 0
        if ole.CoCreateInstance(guid(CLSID_ENUMERATOR), None, ALL_CONTEXTS, guid(IID_ENUMERATOR), ctypes.byref(self.root)):
            raise OSError("no audio devices")

    def find(self):
        for m in self.meters:
            release(m)
        self.meters, devices = [], get(self.root, 3, ctypes.c_int(RENDER), ctypes.c_uint(ACTIVE))
        for i in range(get(devices, 3, kind=ctypes.c_uint)):
            temporary = []
            try:
                device = get(devices, 4, ctypes.c_uint(i)); temporary.append(device)
                manager = get(device, 3, guid(IID_MANAGER2), ctypes.c_uint(ALL_CONTEXTS), None); temporary.append(manager)
                sessions = get(manager, 5); temporary.append(sessions)
                for j in range(get(sessions, 3, kind=ctypes.c_int)):
                    session = get(sessions, 4, ctypes.c_int(j)); temporary.append(session)
                    control = get(session, 0, guid(IID_CONTROL2)); temporary.append(control)
                    pid = get(control, 14, kind=ctypes.c_uint)
                    if pid and program(pid) in ("claude.exe", "claude"):
                        self.meters.append(get(session, 0, guid(IID_METER)))
            except OSError:
                pass            # a device can disappear while we look
            for t in temporary:
                release(t)
        release(devices)

    def level(self):
        """0 to 1, or None while claude has no audio output open."""
        now = time.monotonic()
        if now >= self.next:
            self.next = now + 1
            self.find()
        try:
            return max((get(m, 3, kind=ctypes.c_float) for m in self.meters), default=None)
        except OSError:
            self.next = 0
            return None

    def close(self):
        for m in self.meters:
            release(m)
        release(self.root)
        self.meters = []


def available():
    return sys.platform == "win32"


if __name__ == "__main__":
    meter, end, seen = Meter(), time.time() + float(sys.argv[1] if len(sys.argv) > 1 else 5), []
    while time.time() < end:
        seen.append(meter.level())
        time.sleep(.033)
    print(" ".join("-" if v is None else f"{v:.2f}" for v in seen))
