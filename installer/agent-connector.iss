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
DisableReadyMemo=yes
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

procedure InitializeWizard;
var
  Pad, BtnW, BtnH, BtnY, HeaderH: Integer;
begin
  Pad := ScaleX(20);
  HeaderH := ScaleY(56);
  BtnW := ScaleX(84);
  BtnH := ScaleY(28);

  WizardForm.Caption := 'Agent Connector v{#MyAppVersion}';
  WizardForm.ClientWidth := ScaleX(380);
  WizardForm.ClientHeight := ScaleY(148);
  WizardForm.BorderIcons := [biSystemMenu, biMinimize];

  // Header ringkas tanpa ikon kotak CD default
  WizardForm.MainPanel.SetBounds(0, 0, WizardForm.ClientWidth, HeaderH);
  WizardForm.WizardSmallBitmapImage.Visible := False;
  WizardForm.PageNameLabel.SetBounds(Pad, ScaleY(14), WizardForm.ClientWidth - Pad * 2, ScaleY(20));
  WizardForm.PageDescriptionLabel.SetBounds(Pad, ScaleY(36), WizardForm.ClientWidth - Pad * 2, ScaleY(18));
  WizardForm.Bevel1.Visible := False;

  // Area isi rapat tepat di bawah subjudul
  WizardForm.InnerNotebook.SetBounds(Pad, HeaderH + ScaleY(4), WizardForm.ClientWidth - Pad * 2, ScaleY(36));
  WizardForm.ReadyLabel.SetBounds(0, 0, WizardForm.InnerNotebook.Width, ScaleY(24));

  // Progress bar saat instalasi berjalan
  WizardForm.StatusLabel.SetBounds(0, 0, WizardForm.InnerNotebook.Width, ScaleY(16));
  WizardForm.FilenameLabel.Visible := False;
  WizardForm.ProgressGauge.SetBounds(0, ScaleY(18), WizardForm.InnerNotebook.Width, ScaleY(16));

  // Bar tombol bawah (Install & Batal)
  BtnY := WizardForm.ClientHeight - BtnH - ScaleY(12);
  WizardForm.Bevel.SetBounds(0, BtnY - ScaleY(10), WizardForm.ClientWidth, ScaleY(1));
  WizardForm.BackButton.Visible := False;
  WizardForm.CancelButton.SetBounds(WizardForm.ClientWidth - Pad - BtnW, BtnY, BtnW, BtnH);
  WizardForm.NextButton.SetBounds(WizardForm.CancelButton.Left - ScaleX(8) - BtnW, BtnY, BtnW, BtnH);
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  WizardForm.BackButton.Visible := False;
  WizardForm.CancelButton.Caption := 'Batal';
  if CurPageID = wpReady then
  begin
    WizardForm.PageNameLabel.Caption := 'Pasang Agent Connector';
    WizardForm.PageDescriptionLabel.Caption := 'Berjalan ringan di System Tray & auto-update otomatis.';
    WizardForm.ReadyLabel.Caption := 'Klik Install untuk melanjutkan pemasangan.';
  end
  else if CurPageID = wpInstalling then
  begin
    WizardForm.PageNameLabel.Caption := 'Memasang Agent Connector...';
    WizardForm.PageDescriptionLabel.Caption := 'Mohon tunggu sebentar.';
  end;
end;

procedure InitializeUninstallProgressForm;
var
  Pad, BtnW, BtnH, BtnY, HeaderH: Integer;
begin
  Pad := ScaleX(20);
  HeaderH := ScaleY(56);
  BtnW := ScaleX(84);
  BtnH := ScaleY(28);

  UninstallProgressForm.Caption := 'Uninstall Agent Connector';
  UninstallProgressForm.ClientWidth := ScaleX(380);
  UninstallProgressForm.ClientHeight := ScaleY(148);

  UninstallProgressForm.MainPanel.SetBounds(0, 0, UninstallProgressForm.ClientWidth, HeaderH);
  UninstallProgressForm.WizardSmallBitmapImage.Visible := False;
  UninstallProgressForm.PageNameLabel.SetBounds(Pad, ScaleY(14), UninstallProgressForm.ClientWidth - Pad * 2, ScaleY(20));
  UninstallProgressForm.PageNameLabel.Caption := 'Menghapus Agent Connector...';
  UninstallProgressForm.PageDescriptionLabel.SetBounds(Pad, ScaleY(36), UninstallProgressForm.ClientWidth - Pad * 2, ScaleY(18));
  UninstallProgressForm.PageDescriptionLabel.Caption := 'Mohon tunggu hingga proses selesai.';
  UninstallProgressForm.Bevel1.Visible := False;

  UninstallProgressForm.InnerNotebook.SetBounds(Pad, HeaderH + ScaleY(4), UninstallProgressForm.ClientWidth - Pad * 2, ScaleY(36));
  UninstallProgressForm.StatusLabel.SetBounds(0, 0, UninstallProgressForm.InnerNotebook.Width, ScaleY(16));
  UninstallProgressForm.ProgressBar.SetBounds(0, ScaleY(18), UninstallProgressForm.InnerNotebook.Width, ScaleY(16));

  BtnY := UninstallProgressForm.ClientHeight - BtnH - ScaleY(12);
  UninstallProgressForm.Bevel.SetBounds(0, BtnY - ScaleY(10), UninstallProgressForm.ClientWidth, ScaleY(1));
  UninstallProgressForm.CancelButton.SetBounds(UninstallProgressForm.ClientWidth - Pad - BtnW, BtnY, BtnW, BtnH);
  UninstallProgressForm.CancelButton.Caption := 'Batal';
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
