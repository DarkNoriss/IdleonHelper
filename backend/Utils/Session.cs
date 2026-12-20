using System.Runtime.InteropServices;
using System.Text;

namespace IdleonHelperBackend.Utils;

/// <summary>
/// Whether the Windows session is locked (#243): the input desktop is then the
/// secure desktop ("Winlogon"), which this process cannot open, instead of
/// "Default". It also reads locked while the RDP client is disconnected. For
/// the log only: Frames come from PrintWindow and stay fresh either way, so a
/// locked session no longer ends a Cycle (ADR 0016). Cheap: no Frame.
/// </summary>
internal static class Session
{
  private const uint DesktopReadObjects = 0x0001;
  private const int UoiName = 2;

  public static bool IsLocked()
  {
    var desktop = OpenInputDesktop(0, false, DesktopReadObjects);
    if (desktop == IntPtr.Zero) return true;
    try
    {
      var name = new StringBuilder(256);
      if (!GetUserObjectInformation(desktop, UoiName, name, name.Capacity * 2, out _)) return false;
      return !string.Equals(name.ToString(), "Default", StringComparison.OrdinalIgnoreCase);
    }
    finally
    {
      CloseDesktop(desktop);
    }
  }

  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint desiredAccess);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern bool GetUserObjectInformation(
    IntPtr handle, int index, StringBuilder info, int length, out int needed);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool CloseDesktop(IntPtr desktop);
}
