import { quoteWindowsArgumentLikeLibuv } from '@orca/process-host/windows-command-line'

export type ServeTaskSchedulerInput = {
  /** `DOMAIN\user` of the installing user; the logon trigger fires only for them. */
  userId: string
  /** Absolute conhost.exe: its headless mode hides the console of the console-subsystem `orca.exe`. */
  consoleHostPath: string
  argv: string[]
}

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Task Scheduler expands %VAR% in actions and has no escape for it. */
function assertNoPercent(argv: string[]): void {
  const bad = argv.find((arg) => arg.includes('%'))
  if (bad !== undefined) {
    throw new Error(`Task Scheduler would expand % in ${bad}; choose a path without %.`)
  }
}

/** schtasks /XML reads UTF-16 most reliably, so the declaration matches the bytes install writes. */
export function renderServeTaskXml(input: ServeTaskSchedulerInput): string {
  assertNoPercent(input.argv)
  // conhost matches its own flags unquoted; quote the rest only where the launcher's argv parsing needs it.
  const args = ['--headless', ...input.argv.map(quoteWindowsArgumentLikeLibuv)].join(' ')
  const user = xml(input.userId)
  // Interactive token keeps the user's DPAPI and network credentials, unlike S4U.
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Orca server (orca serve --no-pairing)</Description>
  </RegistrationInfo>
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <UserId>${user}</UserId>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>${user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>7</Priority>
    <RestartOnFailure>
      <Interval>PT1M</Interval>
      <Count>5</Count>
    </RestartOnFailure>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${xml(input.consoleHostPath)}</Command>
      <Arguments>${xml(args)}</Arguments>
    </Exec>
  </Actions>
</Task>
`
}

/** UTF-16LE with a BOM, the encoding the rendered declaration names. */
export function encodeServeTaskXml(content: string): Buffer {
  return Buffer.from(`﻿${content.replace(/\n/g, '\r\n')}`, 'utf16le')
}
