import { Skeleton } from '@/components/ui/skeleton';
import { splitLoadingFigures } from '@/services/token-format';
import { localizeFigures } from '@/services/number-locale';

/** The fields of a balance view (services/share-balance-display.ts) a figure needs. */
type FigureView = { text: string; symbol: string; loading?: boolean };

export function InlineFigureSkeleton({ testID, width = 40, height = 10, label = 'Amount loading' }: { testID?: string; width?: number; height?: number; label?: string }) {
  return (
    <Skeleton inline testID={testID ?? 'share-figure-loading'} width={width} height={height} radius={5} accessibilityLabel={label} />
  );
}

/** Keep the complete amount and its denomination together while loading. */
export function ShareFigure({ view, testID }: { view: FigureView; testID?: string }) {
  return view.loading ? <InlineFigureSkeleton width={72} testID={testID} /> : <>{localizeFigures(view.text)}</>;
}

/**
 * Display text that may hold a loading figure ("… USDC", LOADING_FIGURE), for
 * use inside a <Text>: every loading figure becomes the shimmer, the rest of
 * the text is kept as it is (splitLoadingFigures).
 */
export function FigureText({ text, testID, loadingWidth = 72 }: { text: string | null | undefined; testID?: string; loadingWidth?: number }) {
  if (!text) return null;
  if (text === '—') return <>Unavailable</>;
  if (/^…(?: [A-Za-z][A-Za-z0-9._-]*)?$/.test(text.trim())) {
    return <InlineFigureSkeleton width={loadingWidth} testID={testID} />;
  }
  // The one place a figure gets the reader's separators (services/number-locale.ts).
  const parts = splitLoadingFigures(localizeFigures(text));
  if (parts.length === 1) return <>{parts[0]}</>;
  return (
    <>
      {parts.map((part, i) => (
        <FigurePart key={i} part={part} shimmer={i > 0} testID={testID} />
      ))}
    </>
  );
}

function FigurePart({ part, shimmer, testID }: { part: string; shimmer: boolean; testID?: string }) {
  return (
    <>
      {shimmer ? <InlineFigureSkeleton testID={testID} /> : null}
      {part}
    </>
  );
}
