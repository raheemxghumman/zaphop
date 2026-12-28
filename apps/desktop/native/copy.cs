// Puts files on the clipboard, the way Explorer does with Ctrl+C.
// A single picture is also added as an image, so it pastes into chats and editors.
// Usage: zaphop-copy.exe <file> [more files]. Ends with 0 when it worked.
// Build: csc /target:winexe /out:bin\zaphop-copy.exe copy.cs   (csc comes with Windows' .NET Framework)
using System;
using System.Collections.Specialized;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

static class Program {
  [STAThread]
  static int Main(string[] files) {
    try {
      var list = new StringCollection();
      foreach (var f in files) if (File.Exists(f)) list.Add(f);
      if (list.Count == 0) return 2;
      var data = new DataObject();
      data.SetFileDropList(list);
      // 5 = copy or link. Without it some programs move the file.
      data.SetData("Preferred DropEffect", new MemoryStream(new byte[] { 5, 0, 0, 0 }));
      using (var picture = list.Count == 1 ? Picture(list[0]) : null) {
        if (picture != null) data.SetImage(picture);
        Clipboard.SetDataObject(data, true, 10, 60); // other programs may hold the clipboard for a moment
      }
      return 0;
    } catch { return 1; }
  }

  /** Null for anything Windows cannot draw here, such as HEIC. The file itself is still copied. */
  static Bitmap Picture(string file) {
    if (Array.IndexOf(new[] { ".png", ".jpg", ".jpeg", ".gif", ".bmp" }, Path.GetExtension(file).ToLowerInvariant()) < 0) return null;
    try {
      using (var source = Image.FromFile(file)) {
        if ((long)source.Width * source.Height > 50000000) return null;
        var copy = new Bitmap(source);
        // Phones store photos sideways with a note on how to turn them.
        if (Array.IndexOf(source.PropertyIdList, 0x112) >= 0) copy.RotateFlip(Turn(source.GetPropertyItem(0x112).Value[0]));
        return copy;
      }
    } catch { return null; }
  }
  static RotateFlipType Turn(int orientation) {
    switch (orientation) {
      case 2: return RotateFlipType.RotateNoneFlipX;
      case 3: return RotateFlipType.Rotate180FlipNone;
      case 4: return RotateFlipType.Rotate180FlipX;
      case 5: return RotateFlipType.Rotate90FlipX;
      case 6: return RotateFlipType.Rotate90FlipNone;
      case 7: return RotateFlipType.Rotate270FlipX;
      case 8: return RotateFlipType.Rotate270FlipNone;
      default: return RotateFlipType.RotateNoneFlipNone;
    }
  }
}
