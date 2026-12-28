; Leave nothing behind: remove the "Send to" entry and the startup entry.
!macro customUnInstall
  Delete "$SENDTO\ZapHop.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.zaphop.desktop"
!macroend
