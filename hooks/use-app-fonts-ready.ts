import { useFonts } from 'expo-font';
import { Geist_400Regular } from '@expo-google-fonts/geist/400Regular';
import { Geist_500Medium } from '@expo-google-fonts/geist/500Medium';
import { Geist_600SemiBold } from '@expo-google-fonts/geist/600SemiBold';
import { Geist_700Bold } from '@expo-google-fonts/geist/700Bold';

const fonts = { Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold };

export function useAppFontsReady() {
  const [loaded, error] = useFonts(fonts);
  return loaded || !!error;
}
