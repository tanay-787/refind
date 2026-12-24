import React from 'react';
import { View, Text, ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { useThemeColors } from '@/theme';
import { useJobJournalStore } from '@/hooks';

export interface LiveStatusTextProps {
  onPress?: () => void;
}

export function LiveStatusText({ onPress }: LiveStatusTextProps) {
  const colors = useThemeColors();
  const phase = useJobJournalStore((state) => state.phase);
  const hasCompletedInitialIntake = useJobJournalStore((state) => state.hasCompletedInitialIntake);
  const isProcessing = useJobJournalStore((state) => state.isProcessing);
  const isPaused = useJobJournalStore((state) => state.isPaused);
  const counts = useJobJournalStore((state) => state.counts);

  if (!hasCompletedInitialIntake && (phase === 'source' || phase === 'intake')) {
    return (
      <View style={styles.row}>
        <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
          Finding screenshots...
        </Text>
        <ActivityIndicator size={13} color={colors.primary} />
      </View>
    );
  }

  const { completed, pending, failed, total } = counts;

  if (total === 0) {
    if (isProcessing) {
      return (
        <View style={styles.row}>
          <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
            Preparing your screenshots...
          </Text>
          <ActivityIndicator size={13} color={colors.primary} />
        </View>
      );
    }
    return null;
  }

  if (completed === 0 && (isProcessing || pending > 0)) {
    return (
      <View style={styles.row}>
        <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
          {isPaused ? 'Paused' : 'Preparing your screenshots...'}
        </Text>
        {!isPaused && <ActivityIndicator size={13} color={colors.primary} />}
      </View>
    );
  }

  if (isPaused && pending > 0) {
    return (
      <Pressable onPress={onPress} disabled={!onPress} style={styles.rowInline}>
        <Text style={[styles.monoText, { color: '#F59E0B' }]}>Paused</Text>
        <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
          {` · ${completed.toLocaleString()} screenshots searchable`}
        </Text>
      </Pressable>
    );
  }

  if (pending > 0 || isProcessing) {
    return (
      <View style={styles.rowInline}>
        <Text style={[styles.monoText, { color: colors.primary }]}>
          {`${completed.toLocaleString()} screenshots searchable`}
        </Text>
        <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
          {' · try a word'}
        </Text>
      </View>
    );
  }

  if (failed > 0) {
    return (
      <Pressable onPress={onPress} disabled={!onPress} style={styles.rowInline}>
        <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
          {`${completed.toLocaleString()} screenshots searchable · `}
        </Text>
        <Text style={[styles.monoText, { color: '#EF4444' }]}>
          {`${failed.toLocaleString()} need retry`}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.rowInline}>
      <Text style={[styles.monoText, { color: colors.onSurfaceVariant }]}>
        {`${completed.toLocaleString()} screenshots searchable`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowInline: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  monoText: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 13.5,
  },
});
