import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SoundPressable as Pressable } from '@/components/sound-pressable';

import { useThemedStyles } from '@/components/app-theme-provider';
import { LANGUAGES, type Language } from '@/lib/i18n';

type LanguagePickerProps = {
  /** Highlighted language; null when nothing is picked yet (first launch). */
  value: Language | null;
  onChange: (language: Language) => void;
  disabled?: boolean;
  /** Big full-width buttons for the first launch screen. */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function LanguagePicker({ value, onChange, disabled, large, style }: LanguagePickerProps) {
  const styles = useThemedStyles(baseStyles);
  return (
    <View accessibilityRole="radiogroup" style={[large ? styles.column : styles.row, style]}>
      {LANGUAGES.map((language) => {
        const selected = value === language.id;
        return (
          <Pressable
            key={language.id}
            accessibilityRole="radio"
            accessibilityLabel={language.label}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(language.id)}
            style={({ pressed }) => [
              styles.option,
              large ? styles.largeOption : styles.smallOption,
              selected && styles.selectedOption,
              pressed && styles.pressed,
            ]}>
            <Text style={large ? styles.largeFlag : styles.flag}>{language.flag}</Text>
            <Text
              style={[
                styles.optionText,
                large && styles.largeOptionText,
                selected && styles.selectedOptionText,
              ]}>
              {language.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  column: {
    gap: 14,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: '#49321F',
    backgroundColor: '#202020',
  },
  smallOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
  },
  largeOption: {
    height: 52,
    borderRadius: 26,
    borderColor: '#F28C28',
    backgroundColor: '#171717',
  },
  selectedOption: {
    borderColor: '#F28C28',
    backgroundColor: '#F28C28',
  },
  pressed: {
    opacity: 0.7,
  },
  flag: {
    fontSize: 18,
  },
  largeFlag: {
    fontSize: 22,
  },
  optionText: {
    color: '#F3F0EB',
    fontSize: 15,
    fontWeight: '600',
  },
  largeOptionText: {
    color: '#F28C28',
    fontSize: 19,
  },
  selectedOptionText: {
    color: '#171717',
  },
});
