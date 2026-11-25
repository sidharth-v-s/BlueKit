/**
 * Format-specific Sigma templates.
 *
 * Templates are complete starter rules for common log sources. They are not
 * detections to deploy: every value is a placeholder, and the result must still
 * be validated, adapted to the environment, and tested against local events.
 *
 * `__ID__` and `__DATE__` are replaced at use time so a template never produces
 * a duplicate identifier or a stale creation date.
 */

export const SIGMA_TEMPLATE_ID_TOKEN = '__ID__';
export const SIGMA_TEMPLATE_DATE_TOKEN = '__DATE__';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const DATE_PATTERN = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/u;

export interface SigmaTemplate {
  id: string;
  name: string;
  summary: string;
  logsource: string;
  content: string;
}

export interface SigmaTemplateValues {
  id: string;
  date: string;
}

export const SIGMA_TEMPLATES: readonly SigmaTemplate[] = [
  {
    id: 'windows-office-shell',
    name: 'Office application spawns a shell',
    summary:
      'Process creation where an Office application starts a command interpreter or script host.',
    logsource: 'windows · process_creation',
    content: `title: Office application spawns a shell
id: __ID__
status: experimental
description: Detects an Office application starting a command interpreter or script host. Replace the parent and child lists with the processes expected in your environment.
author: BlueKit template
date: __DATE__
logsource:
  product: windows
  category: process_creation
detection:
  selection_parent:
    ParentImage|endswith:
      - '\\winword.exe'
      - '\\excel.exe'
      - '\\powerpnt.exe'
  selection_child:
    Image|endswith:
      - '\\cmd.exe'
      - '\\powershell.exe'
      - '\\wscript.exe'
      - '\\cscript.exe'
  condition: selection_parent and selection_child
fields:
  - ParentImage
  - Image
  - CommandLine
falsepositives:
  - Legitimate macros or add-ins that start a shell
level: high
tags:
  - attack.execution
  - attack.t1204.002
`,
  },
  {
    id: 'windows-script-host-network',
    name: 'Script host connects to an uncommon port',
    summary:
      'Network connection from a script host to a destination port that is unusual for the environment.',
    logsource: 'windows · network_connection',
    content: `title: Script host connects to an uncommon port
id: __ID__
status: experimental
description: Detects a script host opening a network connection to a destination port that is uncommon in most environments. Confirm the port list before use.
author: BlueKit template
date: __DATE__
logsource:
  product: windows
  category: network_connection
detection:
  selection_image:
    Image|endswith:
      - '\\powershell.exe'
      - '\\wscript.exe'
      - '\\cscript.exe'
  selection_port:
    DestinationPort:
      - 4444
      - 8080
      - 8443
  condition: selection_image and selection_port
fields:
  - Image
  - DestinationIp
  - DestinationPort
  - DestinationHostname
falsepositives:
  - Administrative scripts that use a documented proxy or management port
level: medium
tags:
  - attack.command_and_control
  - attack.t1071.001
`,
  },
  {
    id: 'windows-temp-executable',
    name: 'Executable written to a temporary directory',
    summary: 'File creation of an executable or script in a user or Windows temporary directory.',
    logsource: 'windows · file_event',
    content: `title: Executable written to a temporary directory
id: __ID__
status: experimental
description: Detects an executable or script written to a temporary directory. Temporary paths are common for installers, so review the false-positive list before enabling.
author: BlueKit template
date: __DATE__
logsource:
  product: windows
  category: file_event
detection:
  selection_path:
    TargetFilename|contains:
      - '\\AppData\\Local\\Temp\\'
      - '\\Windows\\Temp\\'
  selection_extension:
    TargetFilename|endswith:
      - '.exe'
      - '.dll'
      - '.scr'
      - '.ps1'
  condition: selection_path and selection_extension
fields:
  - TargetFilename
  - Image
  - User
falsepositives:
  - Software installers and updaters that stage files in a temporary directory
level: medium
tags:
  - attack.execution
  - attack.t1204.002
`,
  },
  {
    id: 'windows-run-key',
    name: 'Run key persistence',
    summary: 'Registry write under a per-user or machine Run key.',
    logsource: 'windows · registry_event',
    content: `title: Run key persistence
id: __ID__
status: experimental
description: Detects a registry write under a Run or RunOnce key. Many legitimate applications use these keys, so baseline the environment first.
author: BlueKit template
date: __DATE__
logsource:
  product: windows
  category: registry_event
detection:
  selection_key:
    TargetObject|contains:
      - '\\CurrentVersion\\Run\\'
      - '\\CurrentVersion\\RunOnce\\'
  condition: selection_key
fields:
  - TargetObject
  - Details
  - Image
  - User
falsepositives:
  - Legitimate software installation and update mechanisms
level: medium
tags:
  - attack.persistence
  - attack.t1547.001
`,
  },
  {
    id: 'linux-web-server-shell',
    name: 'Web server spawns a shell',
    summary: 'Linux process creation where a web server process starts a shell.',
    logsource: 'linux · process_creation',
    content: `title: Web server spawns a shell
id: __ID__
status: experimental
description: Detects a shell started directly by a web server process. Confirm the parent process names used by the web server in your environment.
author: BlueKit template
date: __DATE__
logsource:
  product: linux
  category: process_creation
detection:
  selection_parent:
    ParentImage|endswith:
      - '/nginx'
      - '/apache2'
      - '/httpd'
  selection_child:
    Image|endswith:
      - '/sh'
      - '/bash'
      - '/dash'
  condition: selection_parent and selection_child
fields:
  - ParentImage
  - Image
  - CommandLine
  - User
falsepositives:
  - Web applications that intentionally call shell commands
level: high
tags:
  - attack.execution
  - attack.t1059.004
`,
  },
  {
    id: 'windows-unsigned-user-dll',
    name: 'Unsigned DLL loaded from a user directory',
    summary: 'Image load from a user-writable path where the DLL is not signed.',
    logsource: 'windows · image_load',
    content: `title: Unsigned DLL loaded from a user directory
id: __ID__
status: experimental
description: Detects an unsigned DLL loaded from a user or program-data path. Signing state is not a verdict; review the loaded module and the process that loaded it.
author: BlueKit template
date: __DATE__
logsource:
  product: windows
  category: image_load
detection:
  selection_path:
    ImageLoaded|startswith:
      - 'C:\\Users\\'
      - 'C:\\ProgramData\\'
  filter_signed:
    Signed: true
  condition: selection_path and not filter_signed
fields:
  - ImageLoaded
  - Image
  - Signed
  - Signature
falsepositives:
  - Unsigned in-house or development binaries in user-writable paths
level: medium
tags:
  - attack.defense_evasion
  - attack.t1574.002
`,
  },
];

export function getSigmaTemplate(templateId: string): SigmaTemplate {
  const template = SIGMA_TEMPLATES.find((entry) => entry.id === templateId);
  if (!template) throw new Error(`Unknown Sigma template "${templateId}".`);
  return template;
}

export function instantiateSigmaTemplate(templateId: string, values: SigmaTemplateValues): string {
  const template = getSigmaTemplate(templateId);
  if (!UUID_PATTERN.test(values.id)) {
    throw new Error('A template needs a UUID rule id.');
  }
  if (!DATE_PATTERN.test(values.date)) {
    throw new Error('A template needs a YYYY-MM-DD creation date.');
  }
  return template.content
    .replaceAll(SIGMA_TEMPLATE_ID_TOKEN, values.id)
    .replaceAll(SIGMA_TEMPLATE_DATE_TOKEN, values.date);
}
