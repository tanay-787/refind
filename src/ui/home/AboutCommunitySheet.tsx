import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Platform, ToastAndroid } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import {
  BottomSheet,
  Card,
  Button,
  Separator,
  PressableFeedback
} from 'heroui-native';

import { useThemeColors } from '@/theme';
import { useEngineStats } from '@/hooks';
import { useEngineStore } from '@/stores/useEngineStore';
import { usePermissionContext } from '@/providers/PermissionProvider';
import { IconView } from '@/ui/IconView';
import { GitHubIcon } from '@/ui/icons';
import { RadialChart } from '@/ui/charts/radial-chart';
import { IS_BETA_BUILD, exportLocalMetricsReport } from '@/core/metrics/localMetrics';

interface AboutCommunitySheetProps {
  visible: boolean;
  onDismiss: () => void;
}

export const AboutCommunitySheet = React.memo(({ visible, onDismiss }: AboutCommunitySheetProps) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const sync = useEngineStore(state => state.sync);
  const isSyncing = useEngineStore(state => state.isSyncing);
  const isPaused = useEngineStore(state => state.isPaused);
  const isProcessing = useEngineStore(state => state.isProcessing);
  const pause = useEngineStore(state => state.pause);
  const resume = useEngineStore(state => state.resume);
  const retryFailed = useEngineStore(state => state.retryFailed);
  const { hasNotificationPermission, checkAndRequestNotificationPermission } = usePermissionContext();
  const [isExporting, setIsExporting] = useState(false);

  const appVersion = Constants?.expoConfig?.version ?? '1.9.0';

  const {
    completedCount,
    pendingCount,
    failedCount,
    readyPercentage,
    chartData,
  } = useEngineStats();

  const handleRescan = useCallback(async () => {
    try {
      await sync();
    } catch (e) {
      console.error('[AboutCommunitySheet] Rescan failed:', e);
    }
  }, [sync]);

  const handleTogglePause = useCallback(() => {
    if (isPaused) {
      resume();
    } else {
      pause();
    }
  }, [isPaused, pause, resume]);

  const handleRetryFailed = useCallback(async () => {
    try {
      await retryFailed();
    } catch (e) {
      console.error('[AboutCommunitySheet] Retry failed:', e);
    }
  }, [retryFailed]);

  const handleEnableNotifications = useCallback(async () => {
    if (hasNotificationPermission) {
      if (Platform.OS === 'android') {
        ToastAndroid.show('Alerts are already on', ToastAndroid.SHORT);
      }
      return;
    }
    try {
      await checkAndRequestNotificationPermission();
    } catch (e) {
      console.warn('[AboutCommunitySheet] Notification prompt failed:', e);
    }
  }, [hasNotificationPermission, checkAndRequestNotificationPermission]);

  const openUrl = useCallback(async (url: string) => {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      console.warn('[AboutCommunitySheet] Failed to open URL:', e);
    }
  }, []);

  const handleExportMetrics = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await exportLocalMetricsReport();
    } catch (e) {
      console.error('[AboutCommunitySheet] Metrics export failed:', e);
    } finally {
      setIsExporting(false);
    }
  }, [isExporting]);

  const tileBg = colors.surfaceContainerHighest ?? colors.surfaceVariant;
  const trackColor = colors.surfaceContainerHighest ?? 'rgba(255, 255, 255, 0.08)';

  return (
    <BottomSheet
      isOpen={visible}
      onOpenChange={(open) => {
        if (!open) {
          onDismiss();
        }
      }}
    >
      <BottomSheet.Portal>
        <BottomSheet.Overlay />
        <BottomSheet.Content
          backgroundClassName="rounded-t-[28px]"
          contentContainerClassName="px-5 pt-2 pb-6 gap-3.5"
          contentContainerProps={{
            style: {
              paddingBottom: Math.max(insets.bottom + 16, 28),
            }
          }}
        >
          {/* Card 1: Discovery Engine & Library Status */}
          <Card variant="secondary" className="rounded-2xl p-4 gap-3.5 border border-border">
            {/* Header */}
            <View style={styles.engineHeaderRow}>
              <Text style={[styles.sectionCaption, { color: colors.onSurface }]}>
                DISCOVERY ENGINE
              </Text>
              <Text style={[styles.engineStateLabel, { color: isPaused ? '#F59E0B' : colors.onSurfaceVariant }]}>
                {isPaused ? 'Paused' : pendingCount > 0 || isProcessing ? 'Active' : 'Idle'}
              </Text>
            </View>

            {/* Semicircle Radial Chart */}
            <View style={styles.semicircleWrapper}>
              <View style={styles.semicircleChartContainer}>
                <RadialChart.Root
                  data={chartData}
                  variant="semicircle"
                  barWidth={8}
                  gap={4}
                  style={{ width: '100%', height: 112 }}
                >
                  <RadialChart.Tracks color={trackColor} />
                  <RadialChart.Bars />
                  <RadialChart.Label
                    placeholder=""
                    placeholderValue={`${readyPercentage}%`}
                    formatValue={(point) => `${point.value.toLocaleString()}`}
                    valueStyle={[styles.semiCenterValue, { color: colors.onSurface }]}
                  />
                </RadialChart.Root>
              </View>

              {/* Semantic Legend Dots (Centered) */}
              <View style={styles.semiFooterRow}>
                <View style={styles.stageDotsRow}>
                  <View style={styles.stageDotItem}>
                    <View style={[styles.stageDot, { backgroundColor: '#10B981' }]} />
                    <Text style={[styles.stageDotLabel, { color: colors.onSurface }]}>
                      {`${completedCount.toLocaleString()} Ready`}
                    </Text>
                  </View>
                  <View style={styles.stageDotItem}>
                    <View style={[styles.stageDot, { backgroundColor: '#F59E0B' }]} />
                    <Text style={[styles.stageDotLabel, { color: pendingCount > 0 ? colors.onSurface : colors.onSurfaceVariant }]}>
                      {`${pendingCount.toLocaleString()} Pending`}
                    </Text>
                  </View>
                  <View style={styles.stageDotItem}>
                    <View style={[
                      styles.stageDot,
                      { backgroundColor: failedCount > 0 ? '#EF4444' : 'rgba(239, 68, 68, 0.35)' }
                    ]} />
                    <Text style={[
                      styles.stageDotLabel,
                      { color: failedCount > 0 ? '#EF4444' : colors.onSurfaceVariant }
                    ]}>
                      {`${failedCount.toLocaleString()} Failed`}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <Separator variant="thin" />

            {/* Single Engine Controls Row */}
            <View style={styles.controlsRow}>
              {(pendingCount > 0 || isProcessing || isPaused) && (
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={handleTogglePause}
                  className="flex-1 rounded-xl"
                  style={styles.controlBtn}
                >
                  <IconView
                    name={isPaused ? 'play_arrow' : 'pause'}
                    size={15}
                    weight="medium"
                    tintColor={colors.onSecondaryContainer ?? colors.onSurface}
                  />
                  <Button.Label style={[styles.controlBtnText, { color: colors.onSecondaryContainer ?? colors.onSurface }]}>
                    {isPaused ? 'Resume' : 'Pause'}
                  </Button.Label>
                </Button>
              )}

              <Button
                size="sm"
                variant="secondary"
                onPress={handleRescan}
                isDisabled={isSyncing}
                className="flex-1 rounded-xl"
                style={styles.controlBtn}
              >
                <IconView
                  name="sync"
                  size={15}
                  weight="medium"
                  tintColor={colors.onSecondaryContainer ?? colors.onSurface}
                />
                <Button.Label
                  numberOfLines={1}
                  style={[styles.controlBtnText, { color: colors.onSecondaryContainer ?? colors.onSurface }]}
                >
                  {isSyncing ? 'Scanning' : 'Rescan'}
                </Button.Label>
              </Button>

              <Button
                size="sm"
                variant="secondary"
                onPress={handleEnableNotifications}
                className="flex-1 rounded-xl"
                style={styles.controlBtn}
                accessibilityLabel="Configure background indexing notifications"
              >
                <IconView
                  name={hasNotificationPermission ? 'notifications_active' : 'notifications_off'}
                  size={15}
                  weight="medium"
                  tintColor={colors.onSecondaryContainer ?? colors.onSurface}
                />
                <Button.Label
                  style={[
                    styles.controlBtnText,
                    { color: colors.onSecondaryContainer ?? colors.onSurface },
                  ]}
                >
                  Alerts
                </Button.Label>
              </Button>
            </View>

            {failedCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onPress={handleRetryFailed}
                className="w-full rounded-xl"
                style={styles.controlBtn}
              >
                <IconView
                  name="refresh"
                  size={15}
                  weight="medium"
                  tintColor="#EF4444"
                />
                <Button.Label style={[styles.controlBtnText, { color: '#EF4444' }]}>
                  {`Retry ${failedCount.toLocaleString()} failed`}
                </Button.Label>
              </Button>
            )}
          </Card>

          {/* Card 2: Community & Open Source Hub */}
          <Card variant="secondary" className="rounded-2xl p-4 gap-3.5 border border-border">
            {/* Top: Support & Star Copy */}
            <View style={styles.supportHeaderGroup}>
              <Text style={[styles.itemTitle, { color: colors.onSurface }]}>
                Want to support the project?
              </Text>
              <Text style={[styles.itemSubtitle, { color: colors.onSurfaceVariant }]}>
                Star us on GitHub to boost visibility and help the project grow.
              </Text>
            </View>

            {/* Hero Star Button */}
            <Button
              size="md"
              variant="secondary"
              onPress={() => openUrl('https://github.com/tanay-787/refind')}
              className="w-full rounded-xl flex-row items-center justify-center gap-2"
              style={styles.heroStarBtn}
              accessibilityLabel="Star tanay-787/refind on GitHub"
            >
              <GitHubIcon size={18} color={colors.onSecondaryContainer ?? colors.onSurface} />
              <Button.Label style={[styles.heroStarBtnText, { color: colors.onSecondaryContainer ?? colors.onSurface }]}>
                tanay-787/refind
              </Button.Label>
              <IconView
                name="arrow_outward"
                size={14}
                weight="medium"
                tintColor={colors.onSecondaryContainer ?? colors.onSurface}
              />
            </Button>

            <Separator variant="thin" />

            {/* Bottom: Dual Side-by-Side Action Tiles */}
            <View style={styles.actionTilesRow}>
              {/* Left Tile: Report Issue */}
              <PressableFeedback
                onPress={() => openUrl('https://github.com/tanay-787/refind/issues')}
                style={[styles.actionTile, { backgroundColor: tileBg }]}
              >
                <PressableFeedback.Highlight />
                <View style={styles.tileHeader}>
                  <IconView
                    name="bug_report"
                    size={20}
                    weight="medium"
                    tintColor={colors.onSurface}
                  />
                  <IconView
                    name="arrow_outward"
                    size={14}
                    weight="regular"
                    tintColor={colors.outline}
                  />
                </View>
                <Text style={[styles.tileTitle, { color: colors.onSurface }]}>
                  Report Issue
                </Text>
                <Text style={[styles.tileSubtitle, { color: colors.onSurfaceVariant }]}>
                  Bugs &amp; feedback
                </Text>
              </PressableFeedback>

              {/* Right Tile: Contribute Code */}
              <PressableFeedback
                onPress={() => openUrl('https://github.com/tanay-787/refind/blob/master/CONTRIBUTING.md')}
                style={[styles.actionTile, { backgroundColor: tileBg }]}
              >
                <PressableFeedback.Highlight />
                <View style={styles.tileHeader}>
                  <IconView
                    name="code"
                    size={20}
                    weight="medium"
                    tintColor={colors.onSurface}
                  />
                  <IconView
                    name="arrow_outward"
                    size={14}
                    weight="regular"
                    tintColor={colors.outline}
                  />
                </View>
                <Text style={[styles.tileTitle, { color: colors.onSurface }]}>
                  Contribute
                </Text>
                <Text style={[styles.tileSubtitle, { color: colors.onSurfaceVariant }]}>
                  Roadmap &amp; PRs
                </Text>
              </PressableFeedback>
            </View>

            <Separator variant="thin" />

            <View style={styles.updateRow}>
              <Text style={[styles.versionText, { color: colors.onSurfaceVariant }]}>
                {`v${appVersion}${IS_BETA_BUILD ? '-beta' : ''}`}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => openUrl('https://github.com/tanay-787/refind/releases/latest')}
                className="rounded-xl flex-row items-center gap-1.5"
                style={styles.updateBtn}
                accessibilityLabel={`Check for updates on GitHub. Installed version ${appVersion}${IS_BETA_BUILD ? '-beta' : ''}`}
              >
                <Button.Label style={[styles.controlBtnText, { color: colors.onSecondaryContainer ?? colors.onSurface }]}>
                  Check for updates
                </Button.Label>
                <IconView
                  name="arrow_outward"
                  size={14}
                  weight="medium"
                  tintColor={colors.onSecondaryContainer ?? colors.onSurface}
                />
              </Button>
            </View>
          </Card>

            {/* Footer */}
          {IS_BETA_BUILD && (
            <Button
              size="md"
              variant="secondary"
              onPress={handleExportMetrics}
              isDisabled={isExporting}
              className="w-full rounded-xl flex-row items-center justify-center gap-2"
              style={styles.heroStarBtn}
            >
              <IconView
                name="analytics"
                size={16}
                weight="medium"
                tintColor={colors.onSecondaryContainer ?? colors.onSurface}
              />
              <Button.Label style={[styles.heroStarBtnText, { color: colors.onSecondaryContainer ?? colors.onSurface }]}>
                {isExporting ? 'Exporting metrics...' : 'Export Metrics JSON (Beta)'}
              </Button.Label>
            </Button>
          )}
          <Text style={[styles.footerText, { color: colors.onSurfaceVariant }]}>
            Nothing ever leaves your device
          </Text>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
});

AboutCommunitySheet.displayName = 'AboutCommunitySheet';

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  brandingGroup: {
    gap: 2,
  },
  title: {
    fontFamily: 'Newsreader_600SemiBold',
    fontSize: 26,
    letterSpacing: -0.5,
  },
  tagline: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  versionText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 12,
  },
  engineHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionCaption: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    letterSpacing: 0.5,
  },
  headerRescanBtn: {
    height: 28,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
  },
  semicircleWrapper: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  semicircleChartContainer: {
    width: '100%',
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  semiCenterValue: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 20,
    letterSpacing: -0.5,
  },
  semiFooterRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 2,
  },
  stageDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  stageDotItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stageDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  stageDotLabel: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11,
  },
  rescanText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
  },
  engineStateLabel: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 11.5,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  controlBtn: {
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  controlBtnText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
  },
  supportHeaderGroup: {
    gap: 4,
    paddingHorizontal: 2,
    paddingTop: 2,
  },
  itemTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  itemSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  heroStarBtn: {
    height: 40,
    borderRadius: 12,
  },
  heroStarBtnText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 13,
  },
  actionTilesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionTile: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    overflow: 'hidden',
    gap: 4,
  },
  tileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  tileTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
  },
  tileSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
  },
  updateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  updateBtn: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 2,
  },
});
