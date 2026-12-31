; Inno Setup Script untuk Agent Connector
; Build: ISCC.exe /DMyAppVersion=0.1.0 installer\agent-connector.iss

#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif

#define MyAppName "Agent Connector"
#define MyAppPublisher "Agent Connector"
#define MyAppExeName "agent-connector.exe"

[Setup]
; AppId tetap agar upgrade in-place selalu mengenali instalasi versi sebelumnya.
AppId={{B4E8A6C2-9F31-4D7E-A512-7C8E2F901D4A}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\AgentConnector
DefaultGroupName={#MyAppName}
UsePreviousAppDir=no
; 1-Click Installer: tanpa wizard Next-Next, langsung ekstrak & jalankan.
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
ShowLanguageDialog=no
; Per-user install: tidak butuh hak admin / UAC.
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=AgentConnector-Setup-{#MyAppVersion}
SetupIconFile=..\agent\assets\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Deteksi & tutup daemon yang sedang berjalan saat upgrade/uninstall.
AppMutex=Local\AgentConnectorMutex
CloseApplications=force
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\agent\target\release\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"; IconFilename: "{sys}\shell32.dll"; IconIndex: 131
Name: "{userdesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"

[Registry]
; Autostart per-user (headless) setiap Windows login.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AgentConnector"; ValueData: """{app}\{#MyAppExeName}"" --daemon"; Flags: uninsdeletevalue
; Bersihkan entri autostart nama lama (jika ada) agar tidak dobel.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "NotifDoAgent"; Flags: deletevalue

[Run]
; Install pertama interaktif (belum ada client.json dan bukan silent update): buka layar aktivasi.
Filename: "{app}\{#MyAppExeName}"; Flags: nowait; Check: NeedsFirstSetup
; Upgrade / silent auto-update / sudah teraktivasi: langsung jalankan --daemon di System Tray tanpa buka jendela.
Filename: "{app}\{#MyAppExeName}"; Parameters: "--daemon"; Flags: nowait runhidden; Check: ShouldRunDaemon

[Code]
function HasExistingConfig: Boolean;
begin
  Result :=
    FileExists(ExpandConstant('{localappdata}\AgentConnector\client.json')) or
    FileExists(ExpandConstant('{app}\client.json'));
end;

function NeedsFirstSetup: Boolean;
begin
  Result := (not HasExistingConfig) and (not WizardSilent);
end;

function ShouldRunDaemon: Boolean;
begin
  Result := HasExistingConfig or WizardSilent;
end;

// Hentikan proses agent-connector.exe sebelum Inno Setup mengecek AppMutex / menimpa / menghapus file.
procedure KillRunningAgent;
var
  ResultCode: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM {#MyAppExeName} /F /T', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Sleep(500);
end;

function InitializeSetup: Boolean;
begin
  KillRunningAgent;
  Result := True;
end;

function InitializeUninstall: Boolean;
begin
  KillRunningAgent;
  Result := True;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  KillRunningAgent;
end;
