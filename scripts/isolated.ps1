# Runs a command in its own window station, which has its own clipboard. Nothing it copies reaches the person's.
param([string]$Line, [string]$Log, [int]$Seconds = 100)
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Iso {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct SI { public int cb; public string r, desk, title; public int x,y,w,h,cx,cy,fill,flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateWindowStationW(string n, uint f, uint a, IntPtr s);
  [DllImport("user32.dll", SetLastError=true)] static extern IntPtr GetProcessWindowStation();
  [DllImport("user32.dll", SetLastError=true)] static extern bool SetProcessWindowStation(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateDesktopW(string n, IntPtr d, IntPtr m, uint f, uint a, IntPtr s);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool GetUserObjectInformationW(IntPtr h, int i, StringBuilder b, int l, out int n);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateProcessW(string a, StringBuilder c, IntPtr p, IntPtr t, bool inh, uint f, IntPtr e, string d, ref SI s, out PI pi);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int c);
  public static string Run(string line, string dir, int seconds) {
    var old = GetProcessWindowStation();
    var ws = CreateWindowStationW(null, 0, 0x37F, IntPtr.Zero); if (ws == IntPtr.Zero) return "no station " + Marshal.GetLastWin32Error();
    var name = new StringBuilder(256); int n; GetUserObjectInformationW(ws, 2, name, 512, out n);
    if (!SetProcessWindowStation(ws)) return "no switch " + Marshal.GetLastWin32Error();
    var d = CreateDesktopW("Default", IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero); var de = Marshal.GetLastWin32Error();
    SetProcessWindowStation(old); if (d == IntPtr.Zero) return "no desktop " + de;
    var s = new SI(); s.cb = Marshal.SizeOf(s); s.desk = name + "\\Default"; PI p;
    if (!CreateProcessW(null, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, dir, ref s, out p)) return "no process " + Marshal.GetLastWin32Error();
    if (WaitForSingleObject(p.p, (uint)seconds * 1000) != 0) return "still running " + p.pid;
    int c; GetExitCodeProcess(p.p, out c); return "exit " + c;
  }
}
'@
[Iso]::Run("cmd /c `"$Line > `"$Log`" 2>&1`"", (Get-Location).Path, $Seconds)
