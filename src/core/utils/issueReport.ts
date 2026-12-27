import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as WebBrowser from 'expo-web-browser';

const GITHUB_NEW_ISSUE_URL = 'https://github.com/tanay-787/refind/issues/new';

export interface IssueReportPayload {
  message: string;
  code?: string | null;
}

export function buildGitHubIssueUrl({ message, code }: IssueReportPayload): string {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const errorCode = code ?? 'ERROR';
  const cleanMessage = message.trim().slice(0, 500);
  const titleSummary = cleanMessage.replace(/\s+/g, ' ').slice(0, 72);
  const title = `[BUG] ${errorCode}: ${titleSummary}`;

  const deviceLine = [Device.brand, Device.modelName].filter(Boolean).join(' ') || 'unknown';
  const osLine = `${Platform.OS} ${String(Platform.Version)}`;

  const body = [
    '## Error Details',
    `- **Code:** \`${errorCode}\``,
    `- **Message:**`,
    '```',
    cleanMessage,
    '```',
    '',
    '## Environment',
    `- **App version:** ${version}`,
    `- **OS:** ${osLine}`,
    `- **Device:** ${deviceLine}`,
    '',
    '## Steps to reproduce',
    '1. ',
    '',
    '_No screenshots or personal files are included automatically._',
  ].join('\n');

  const params = new URLSearchParams({
    type: 'Bug',
    labels: 'bug',
    title,
    body,
  });
  return `${GITHUB_NEW_ISSUE_URL}?${params.toString()}`;
}

export async function openGitHubIssueReport(payload: IssueReportPayload): Promise<void> {
  const url = buildGitHubIssueUrl(payload);
  await WebBrowser.openBrowserAsync(url);
}
