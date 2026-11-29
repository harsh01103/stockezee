$ErrorActionPreference = 'Stop'
$taskName = 'StockProject - Daily Equity Research'
$entry = (Resolve-Path (Join-Path $PSScriptRoot 'refreshEquityPicks.js')).Path
$node = (Get-Command node.exe -ErrorAction Stop).Source
$argument = '"' + $entry + '"'
$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing -and $existing.Actions.Arguments -ne $argument) {
    throw 'A different task already uses this name.'
}
$india = [TimeZoneInfo]::FindSystemTimeZoneById('India Standard Time')
$today = [TimeZoneInfo]::ConvertTime([DateTimeOffset]::UtcNow, $india).ToString('yyyy-MM-dd')
$boundary = $today + 'T16:10:00+05:30'
$trigger = New-ScheduledTaskTrigger -Daily -At ([DateTimeOffset]::Parse($boundary).LocalDateTime)
$trigger.StartBoundary = $boundary
$action = New-ScheduledTaskAction -Execute $node -Argument $argument -WorkingDirectory (Split-Path $PSScriptRoot -Parent)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 5) -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Refresh the NSE and BSE model rankings at 16:10 IST using read-only market data.' -Force | Out-Null
Get-ScheduledTaskInfo -TaskName $taskName | Select-Object TaskName,NextRunTime,LastTaskResult
