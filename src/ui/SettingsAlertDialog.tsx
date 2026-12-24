import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '@/theme';

interface SettingsAlertDialogProps {
  visible: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
}

export function SettingsAlertDialog({ visible, onDismiss, onConfirm }: SettingsAlertDialogProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

  if (!visible) return null;

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      visible={visible}
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View
        style={[
          styles.backdrop,
          {
            paddingTop: Math.max(insets.top, 24),
            paddingBottom: Math.max(insets.bottom, 32),
          },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceContainerHigh }
          ]}
        >
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Photo Access Required
          </Text>

          <Text style={[styles.message, { color: colors.onSurfaceVariant }]}>
            Android hides new screenshots when &quot;Select photos&quot; is chosen. Allow full photo access in Settings so Refind can keep them searchable.
          </Text>

          <View style={styles.actions}>
            <Pressable
              onPress={onDismiss}
              android_ripple={{ color: colors.surfaceVariant, borderless: false }}
              style={styles.button}
            >
              <Text style={[styles.buttonText, { color: colors.onSurfaceVariant }]}>
                Cancel
              </Text>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              android_ripple={{ color: colors.primaryContainer, borderless: false }}
              style={styles.button}
            >
              <Text style={[styles.buttonText, { color: colors.primary }]}>
                Open Settings
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 28,
    padding: 24,
    elevation: 6,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 20,
    marginBottom: 12,
  },
  message: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  button: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  buttonText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
  },
});
