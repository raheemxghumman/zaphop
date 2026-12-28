// Remembers what is on the Windows clipboard before a test, and puts it back.
import { execFileSync } from 'node:child_process';

const ps = (script, input = '') => execFileSync('powershell', ['-NoProfile', '-STA', '-Command', `Add-Type -AssemblyName System.Windows.Forms; ${script}`], { input, encoding: 'utf8', env: { ...process.env, ZH_KEPT: input } }).trim();
// Files somebody has copied in Explorer: remember the list, and whether it was a cut.
export const copiedFiles = ps(`$d=[Windows.Forms.Clipboard]::GetDataObject(); if($d.GetDataPresent('FileDrop')){ $e=$d.GetData('Preferred DropEffect'); $n=5; if($e){$n=$e.ReadByte()}; ConvertTo-Json -Compress @{ effect=$n; files=@($d.GetData('FileDrop')) } }`);
export const putFilesBack = () => ps(`$k=$env:ZH_KEPT | ConvertFrom-Json; $l=New-Object Collections.Specialized.StringCollection; $k.files | % { [void]$l.Add($_) }; $d=New-Object Windows.Forms.DataObject; $d.SetFileDropList($l); $d.SetData('Preferred DropEffect',(New-Object IO.MemoryStream(,[byte[]]($k.effect,0,0,0)))); [Windows.Forms.Clipboard]::SetDataObject($d,$true); [Windows.Forms.Clipboard]::GetFileDropList().Count`, copiedFiles);

/** Copied text, or null when the clipboard holds something these tests cannot put back. */
const kinds = copiedFiles ? 'files' : ps(`$d=[Windows.Forms.Clipboard]::GetDataObject(); if(!$d -or !$d.GetFormats().Length){'empty'} elseif($d.GetDataPresent('Bitmap')){'other'} elseif($d.GetDataPresent('UnicodeText')){'text'} else {'other'}`);
const text = kinds === 'text' ? ps(`[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([Windows.Forms.Clipboard]::GetText()))`) : '';
export const canRestore = kinds !== 'other';
export function restore() {
  if (copiedFiles) putFilesBack();
  else if (text) ps(`[Windows.Forms.Clipboard]::SetText([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:ZH_KEPT)))`, text);
  else ps('[Windows.Forms.Clipboard]::Clear()');
}

/** Copied files, and the size of a copied picture. */
export const clipboardNow = () => JSON.parse(ps(`$i=[Windows.Forms.Clipboard]::GetImage(); ConvertTo-Json -Compress @{ files=@([Windows.Forms.Clipboard]::GetFileDropList()); image=$(if($i){"$($i.Width)x$($i.Height)"}else{''}) }`));
