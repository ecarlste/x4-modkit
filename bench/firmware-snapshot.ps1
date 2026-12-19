<#
.SYNOPSIS
  Writes what Windows can see of the BIOS/UEFI settings to a sorted text file, so two snapshots
  (for example before and after a BIOS flash) can be compared with a plain diff.

.DESCRIPTION
  Windows can't read the BIOS menu, but it sees the effect of most settings: SVM, the TPM,
  Secure Boot, memory speed and voltage, the UEFI boot entries, sleep states, which devices
  are present or disabled, PCIe link speeds, wake sources and VBS/IOMMU support.
  Settings with no effect Windows can see (fan curves stored in the BIOS, RGB, restore after
  power loss, the boot logo) aren't covered.

  Run it elevated: the TPM, Secure Boot, bcdedit and some device properties need admin.
  Values that change from moment to moment (clocks, temperatures, uptime) are left out.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File firmware-snapshot.ps1 -Out before.txt
#>
param([Parameter(Mandatory)][string]$Out)

$ErrorActionPreference = 'Continue'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Section([string]$name, [scriptblock]$body) {
  $lines.Add('')
  $lines.Add("## $name")
  try {
    $result = & $body 2>&1 | ForEach-Object { "$_".TrimEnd() } | Where-Object { $_ -ne '' }
    foreach ($l in $result) { $lines.Add($l) }
  } catch { $lines.Add("ERROR: $($_.Exception.Message)") }
}
function Format-Props($obj, [string[]]$props) {
  foreach ($p in $props) { "$p = $($obj.$p)" }
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$lines.Add("# Firmware-visible settings snapshot")
$lines.Add("elevated = $isAdmin")

Add-Section 'BIOS and board' {
  $b = Get-CimInstance Win32_BIOS
  Format-Props $b 'Manufacturer','SMBIOSBIOSVersion','ReleaseDate','SMBIOSMajorVersion','SMBIOSMinorVersion'
  $bb = Get-CimInstance Win32_BaseBoard
  Format-Props $bb 'Manufacturer','Product','Version'
  "firmware_type = $env:firmware_type"
}

Add-Section 'CPU' {
  $c = Get-CimInstance Win32_Processor | Select-Object -First 1
  Format-Props $c 'Name','NumberOfCores','NumberOfLogicalProcessors','MaxClockSpeed','VirtualizationFirmwareEnabled','VMMonitorModeExtensions','SecondLevelAddressTranslationExtensions','L2CacheSize','L3CacheSize'
  $r = Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0'
  'microcode (Update Revision) = ' + (($r.'Update Revision' | ForEach-Object { '{0:x2}' -f $_ }) -join '')
  "HypervisorPresent = $((Get-CimInstance Win32_ComputerSystem).HypervisorPresent)"
}

Add-Section 'Memory' {
  Get-CimInstance Win32_PhysicalMemory | Sort-Object DeviceLocator | ForEach-Object {
    "$($_.DeviceLocator): $($_.Manufacturer) $($_.PartNumber.Trim()) $([math]::Round($_.Capacity/1GB)) GB, Speed=$($_.Speed) Configured=$($_.ConfiguredClockSpeed) ConfiguredVoltage=$($_.ConfiguredVoltage) Min=$($_.MinVoltage) Max=$($_.MaxVoltage)"
  }
}

Add-Section 'TPM' {
  $t = Get-Tpm
  Format-Props $t 'TpmPresent','TpmReady','TpmEnabled','TpmActivated','TpmOwned','ManufacturerIdTxt','ManufacturerVersion','ManagedAuthLevel','OwnerClearDisabled','AutoProvisioning','LockedOut'
  $w = Get-CimInstance -Namespace root/cimv2/Security/MicrosoftTpm -ClassName Win32_Tpm
  "SpecVersion = $($w.SpecVersion)"
  "ManufacturerVersionFull20 = $($w.ManufacturerVersionFull20)"
}

Add-Section 'Secure Boot' {
  "SecureBootEnabled = $(try { Confirm-SecureBootUEFI } catch { $_.Exception.Message })"
  $sb = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction SilentlyContinue
  "UEFISecureBootEnabled (registry) = $($sb.UEFISecureBootEnabled)"
  foreach ($v in 'SetupMode','PK','KEK','db','dbx') {
    try {
      $bytes = (Get-SecureBootUEFI -Name $v -ErrorAction Stop).Bytes
      if ($v -eq 'SetupMode') { "SetupMode = $($bytes[0])" } else { "$v bytes = $($bytes.Length)" }
    } catch { "$v = $($_.Exception.Message)" }
  }
}

Add-Section 'VBS, HVCI and DMA protection (Win32_DeviceGuard)' {
  $g = Get-CimInstance -Namespace root/Microsoft/Windows/DeviceGuard -ClassName Win32_DeviceGuard
  "AvailableSecurityProperties = $($g.AvailableSecurityProperties -join ',')  (1 hypervisor, 2 Secure Boot, 3 DMA protection, 4 Secure Memory Overwrite, 5 NX, 6 SMM mitigations, 7 MBEC/GMET, 8 APIC virtualization)"
  "RequiredSecurityProperties = $($g.RequiredSecurityProperties -join ',')"
  "SecurityServicesConfigured = $($g.SecurityServicesConfigured -join ',')"
  "SecurityServicesRunning = $($g.SecurityServicesRunning -join ',')"
  "VirtualizationBasedSecurityStatus = $($g.VirtualizationBasedSecurityStatus)"
}

Add-Section 'UEFI boot entries (bcdedit /enum firmware)' {
  bcdedit /enum firmware | Where-Object { $_ -match '^(identifier|description|displayorder|device|path|timeout|-)' -or $_ -match '^\s+\{' }
}

Add-Section 'Sleep states (powercfg /a)' { powercfg /a }

Add-Section 'Devices armed to wake (powercfg /devicequery wake_armed)' { powercfg /devicequery wake_armed | Sort-Object }

Add-Section 'Network adapters' {
  Get-NetAdapter | Sort-Object Name | ForEach-Object {
    $pm = Get-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue
    "$($_.Name): $($_.InterfaceDescription), Status=$($_.Status), WakeOnMagicPacket=$($pm.WakeOnMagicPacket), WakeOnPattern=$($pm.WakeOnPattern)"
  }
}

Add-Section 'Disks' {
  Get-PhysicalDisk | Sort-Object FriendlyName | ForEach-Object { "$($_.FriendlyName): Bus=$($_.BusType) Media=$($_.MediaType) Size=$([math]::Round($_.Size/1GB)) GB Firmware=$($_.FirmwareVersion)" }
}

Add-Section 'PCIe link speed and width (current / max)' {
  Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'PCI\*' } | Sort-Object InstanceId | ForEach-Object {
    $id = $_.InstanceId
    $p = Get-PnpDeviceProperty -InstanceId $id -KeyName DEVPKEY_PciDevice_CurrentLinkSpeed,DEVPKEY_PciDevice_CurrentLinkWidth,DEVPKEY_PciDevice_MaxLinkSpeed,DEVPKEY_PciDevice_MaxLinkWidth -ErrorAction SilentlyContinue
    $v = @{}; foreach ($x in $p) { $v[$x.KeyName] = $x.Data }
    if ($v['DEVPKEY_PciDevice_MaxLinkSpeed']) {
      "$($_.FriendlyName) [$id]: Gen$($v['DEVPKEY_PciDevice_CurrentLinkSpeed']) x$($v['DEVPKEY_PciDevice_CurrentLinkWidth']) / max Gen$($v['DEVPKEY_PciDevice_MaxLinkSpeed']) x$($v['DEVPKEY_PciDevice_MaxLinkWidth'])"
    }
  }
}

Add-Section 'Devices present (class | name | status | instance id), USB and software devices excluded' {
  Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -notmatch '^(USB|HID|SWD|ROOT|STORAGE\\VOLUME|DISPLAY|MONITOR|BTHENUM|BTHLE|BTHLEDEVICE|UMB|SCSI|HTREE|\{)' } |
    Sort-Object Class, FriendlyName, InstanceId | ForEach-Object { "$($_.Class) | $($_.FriendlyName) | $($_.Status) | $($_.InstanceId)" }
}

Add-Section 'USB controllers and hubs' {
  Get-PnpDevice -PresentOnly -Class USB | Where-Object { $_.FriendlyName -match 'Controller|Root Hub' } | Sort-Object FriendlyName, InstanceId | ForEach-Object { "$($_.FriendlyName) | $($_.Status) | $($_.InstanceId)" }
}

Add-Section 'Devices with a problem' {
  $bad = Get-PnpDevice -PresentOnly | Where-Object { $_.Status -ne 'OK' -and $_.Status -ne 'Unknown' }
  if ($bad) { $bad | Sort-Object InstanceId | ForEach-Object { "$($_.Class) | $($_.FriendlyName) | $($_.Status) | $($_.InstanceId)" } } else { 'none' }
}

Add-Section 'Power plan' { powercfg /getactivescheme }

[IO.File]::WriteAllLines($Out, $lines, (New-Object Text.UTF8Encoding $false))
"wrote $($lines.Count) lines to $Out"
