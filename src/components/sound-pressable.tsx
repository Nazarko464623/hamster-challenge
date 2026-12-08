import { Pressable as NativePressable, type PressableProps } from 'react-native';

import { playSound } from '@/lib/sounds';

export function SoundPressable({ onPressIn, ...props }: PressableProps) {
  return (
    <NativePressable
      {...props}
      onPressIn={(event) => {
        void playSound('button');
        onPressIn?.(event);
      }}
    />
  );
}
