import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Dimensions,
  ActivityIndicator,
  StyleSheet,
  useColorScheme,
  Platform,
  ToastAndroid,
} from 'react-native';
import { useToast } from 'heroui-native';
import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SystemBars } from 'react-native-edge-to-edge';

import { useSearch } from '@/hooks';
import { useEngineStore } from '@/stores/useEngineStore';
import { usePermissionContext } from '@/providers/PermissionProvider';
import { openGitHubIssueReport } from '@/core/utils/issueReport';
import { useThemeColors } from '@/theme';
import {
  Header,
  SearchBar,
  ResultsList,
  NoResultsState,
  GrantPermissionScreen,
  IdleDashboard,
  AboutCommunitySheet,
} from '@/ui/home';
import { NotificationPromptDialog } from '@/ui/NotificationPromptDialog';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const COLUMN_COUNT = 2;
const SPACING = 12;
const ITEM_SIZE = (SCREEN_WIDTH - (SPACING * (COLUMN_COUNT + 1))) / COLUMN_COUNT;

export default function HomeScreen() {
  const colorScheme = useColorScheme();
  const [query, setQuery] = useState('');
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const { toast } = useToast();

  const { results, search, loading } = useSearch();
  const [delayedLoading, setDelayedLoading] = useState(false);
  const [prevLoading, setPrevLoading] = useState(loading);

  if (prevLoading !== loading) {
    setPrevLoading(loading);
    if (!loading) {
      setDelayedLoading(false);
    }
  }

  const sync = useEngineStore(state => state.sync);
  const milestoneToast = useEngineStore(state => state.milestoneToast);
  const clearMilestoneToast = useEngineStore(state => state.clearMilestoneToast);
  const lastError = useEngineStore(state => state.lastError);
  const lastErrorCode = useEngineStore(state => state.lastErrorCode);
  const clearLastError = useEngineStore(state => state.clearLastError);
  const { hasMediaPermission, hasNotificationPermission, requestPermissions } = usePermissionContext();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const shouldHideNavBar = Boolean(hasMediaPermission);

  useFocusEffect(
    useCallback(() => {
      SystemBars.setHidden({ statusBar: false, navigationBar: shouldHideNavBar });
    }, [shouldHideNavBar])
  );

  useEffect(() => {
    // Hide splash screen only when this screen mounts
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timeout = setTimeout(() => {
      setDelayedLoading(true);
    }, 300);
    return () => clearTimeout(timeout);
  }, [loading]);

  // Trigger search on query change with debounce
  useEffect(() => {
    const handler = setTimeout(() => {
      search(query);
    }, 300);

    return () => clearTimeout(handler);
  }, [query, search]);

  // Sync screenshots on mount (only when permission is granted)
  useEffect(() => {
    if (hasMediaPermission) {
      sync().catch((err) => console.error('Error during background sync on home mount:', err));
    }
  }, [sync, hasMediaPermission]);

  // Show custom notification prompt once when user reaches Home without notification access
  useEffect(() => {
    if (!hasMediaPermission || hasNotificationPermission !== false) return;
    let cancelled = false;
    SecureStore.getItemAsync('has_seen_notif_prompt')
      .then((hasSeenPrompt) => {
        if (!cancelled && hasSeenPrompt !== 'true') {
          setShowNotifPrompt(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasMediaPermission, hasNotificationPermission]);

  useEffect(() => {
    if (!milestoneToast) return;
    if (Platform.OS === 'android') {
      const duration = milestoneToast.text.length > 35 ? ToastAndroid.LONG : ToastAndroid.SHORT;
      ToastAndroid.show(milestoneToast.text, duration);
    }
    clearMilestoneToast();
  }, [milestoneToast, clearMilestoneToast]);

  useEffect(() => {
    if (!lastError) return;
    const message = lastError;
    const code = lastErrorCode;
    toast.show({
      variant: 'danger',
      label: message,
      actionLabel: 'Report',
      duration: 6000,
      onActionPress: ({ hide }) => {
        hide();
        void openGitHubIssueReport({ message, code });
      },
    });
    clearLastError();
  }, [lastError, lastErrorCode, toast, clearLastError]);

  const handleGrantPermission = async () => {
    const { media } = await requestPermissions();
    if (media === 'denied') {
      if (Platform.OS === 'android') {
        ToastAndroid.show('Allow all photos so Refind can find new screenshots', ToastAndroid.LONG);
      }
    }
  };

  // Permission gate: render permission screen until the user grants full access
  if (!hasMediaPermission) {
    return (
      <View style={[styles.root, { backgroundColor: colors.surface }]}>
        <GrantPermissionScreen
          onGrantPermission={handleGrantPermission}
        />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <SystemBars
        style={colorScheme === 'dark' ? 'light' : 'dark'}
        hidden={{ statusBar: false, navigationBar: shouldHideNavBar }}
      />

      <Header
        insets={insets}
        onOpenAbout={() => setShowAbout(true)}
      />

      <SearchBar
        onQueryChange={setQuery}
      />

      <View style={styles.mainContainer}>
        {query ? (
          // ACTIVE SEARCH BRANCH
          delayedLoading ? (
            <View style={styles.centeredContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : results.length > 0 ? (
            <ResultsList
              results={results}
              itemSize={ITEM_SIZE}
              spacing={SPACING}
              columnCount={COLUMN_COUNT}
            />
          ) : (
            <View style={styles.centeredContainer}>
              <NoResultsState
                query={query}
                onSuggestionTap={(suggestion) => {
                  setQuery(suggestion);
                  search(suggestion);
                }}
              />
            </View>
          )
        ) : (
          // IDLE DASHBOARD BRANCH
          <IdleDashboard
            recentItems={results}
            itemSize={ITEM_SIZE}
            spacing={SPACING}
            columnCount={COLUMN_COUNT}
          />
        )}
      </View>

      <NotificationPromptDialog
        visible={showNotifPrompt}
        onDismiss={() => setShowNotifPrompt(false)}
      />

      <AboutCommunitySheet
        visible={showAbout}
        onDismiss={() => setShowAbout(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  mainContainer: {
    flex: 1,
  },
  centeredContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
