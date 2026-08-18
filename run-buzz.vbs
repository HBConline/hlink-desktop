' run-buzz.vbs — hide the console and run run-buzz.ps1.
Set sh = CreateObject("WScript.Shell")
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -File ""D:\buzz-main\buzz-main\run-buzz.ps1""", 0, False
