import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogText } from '@/components/ui/dialog-typography';
import { useState, useCallback, useEffect, useRef } from 'react';
import { routedFetch } from '@/services/tor-fetch';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { TextField } from '@/components/ui/form-controls';
import { View, Text, Platform } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { useBackHandler } from '@/hooks/use-back-handler';
import {
  TURNSTILE_INTEGRITY,
  TURNSTILE_SCRIPT_SRC,
  TURNSTILE_SCRIPT_URL,
  TURNSTILE_SITE_KEY,
} from '@/config/turnstile';

// Typing must not clear this one: the captcha stays unavailable until the modal reopens.
const CAPTCHA_LOAD_ERROR = 'Could not load verification. Please close this window and try again.';
const NEWSLETTER_API_URL =
  process.env.EXPO_PUBLIC_NEWSLETTER_API_URL || '/api/newsletter-subscription';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ModalStep = 'form' | 'loading' | 'success';

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};

export function NewsletterModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colorScheme } = useTheme();
  const isDark = colorScheme === 'dark';

  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<ModalStep>('form');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [captchaNode, setCaptchaNode] = useState<View | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);
  const submission = useRef<AbortController | null>(null);

  // Closing, hiding, or unmounting ends this submission's ownership of the UI.
  useEffect(() => {
    if (!visible) submission.current?.abort();
    return () => {
      submission.current?.abort();
    };
  }, [visible]);


  // Initialize only once the portal container and Cloudflare script are ready.
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !TURNSTILE_SITE_KEY || step !== 'form') return;
    const el = captchaNode as unknown as HTMLElement | null;
    if (!(el instanceof HTMLElement)) return;
    let disposed = false;
    // A replacement widget must never reuse the previous widget's token.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTurnstileToken(null);
    const getApi = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;
    const fail = () => {
      if (disposed) return;
      setTurnstileToken(null);
      setError(CAPTCHA_LOAD_ERROR);
    };
    const mountWidget = () => {
      const api = getApi();
      if (disposed || turnstileWidgetId.current !== null) return;
      // The script loaded but did not install `window.turnstile` (it threw, or the
      // integrity check blocked it): say so instead of leaving a blank captcha.
      if (!api) {
        fail();
        return;
      }
      try {
        turnstileWidgetId.current = api.render(el, {
          sitekey: TURNSTILE_SITE_KEY,
          theme: isDark ? 'dark' : 'light',
          callback: (token: string) => {
            if (!disposed) setTurnstileToken(token);
          },
          'error-callback': () => {
            if (!disposed) {
              setTurnstileToken(null);
              setError('Captcha verification failed.');
            }
          },
          'expired-callback': () => {
            if (!disposed) setTurnstileToken(null);
          },
        });
        // A later load worked (e.g. after a theme change): drop the stale load error.
        setError((e) => (e === CAPTCHA_LOAD_ERROR ? null : e));
      } catch {
        fail();
      }
    };
    let script = document.querySelector<HTMLScriptElement>(
      `script[src^="${TURNSTILE_SCRIPT_URL}"]`,
    );
    const scriptFailed = () => {
      script?.remove();
      fail();
    };
    if (getApi()) {
      mountWidget();
    } else {
      const isNew = !script;
      script ??= document.createElement('script');
      script.addEventListener('load', mountWidget);
      script.addEventListener('error', scriptFailed);
      if (isNew) {
        script.src = TURNSTILE_SCRIPT_SRC;
        // Pinned bytes: the browser refuses the script if the hash differs (config/turnstile.ts).
        script.integrity = TURNSTILE_INTEGRITY;
        script.crossOrigin = 'anonymous';
        script.async = true;
        // This listener belongs to the script, not the modal. A failed load
        // must be retryable even if every modal listener has been removed.
        const pendingScript = script;
        script.addEventListener('error', () => pendingScript.remove(), { once: true });
        // Same for a script that loaded without installing its API: its 'load'
        // event will not fire again, so reopening needs a fresh tag.
        script.addEventListener('load', () => {
          if (!getApi()) pendingScript.remove();
        }, { once: true });
        document.head.appendChild(script);
      }
    }
    return () => {
      disposed = true;
      script?.removeEventListener('load', mountWidget);
      script?.removeEventListener('error', scriptFailed);
      if (turnstileWidgetId.current !== null) {
        try {
          getApi()?.remove(turnstileWidgetId.current);
        } catch {}
        turnstileWidgetId.current = null;
      }
    };
  }, [visible, isDark, step, captchaNode]);

  const handleClose = useCallback(() => {
    submission.current?.abort();
    submission.current = null;
    setEmail('');
    setError(null);
    setStep('form');
    setTurnstileToken(null);
    onClose();
  }, [onClose]);

  // Escape key
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [visible, handleClose]);
  useBackHandler(visible, handleClose);

  const handleSubmit = useCallback(async () => {
    if (!email || !EMAIL_REGEX.test(email)) {
      setError((e) => (e === CAPTCHA_LOAD_ERROR ? e : 'Please enter a valid email address.'));
      return;
    }
    if (!turnstileToken) {
      setError((e) => (e === CAPTCHA_LOAD_ERROR ? e : 'Please complete the captcha verification.'));
      return;
    }
    if (submission.current && !submission.current.signal.aborted) return;
    const controller = new AbortController();
    submission.current = controller;
    setStep('loading');
    setError(null);
    try {
      // Same-origin by default, which stays direct: the app's own host already
      // has the connection. Elsewhere, over anon-rpc in a group of its own.
      const send = sameOrigin(NEWSLETTER_API_URL) ? fetch : routedFetch('web', () => true);
      const resp = await send(NEWSLETTER_API_URL, {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, 'cf-turnstile-response': turnstileToken }),
      });
      const data = await resp.json();
      if (controller.signal.aborted) return;
      if (!resp.ok) throw new Error(data.error || 'Failed to subscribe');
      setStep('success');
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setStep('form');
    } finally {
      if (submission.current === controller) submission.current = null;
    }
  }, [email, turnstileToken]);

  return (
    <UtilityDialog footer={step === 'success' ? <DialogButton variant="primary" onPress={handleClose}>Done</DialogButton>
      : step === 'loading' ? undefined : <DialogButton variant="primary" onPress={handleSubmit}>Subscribe</DialogButton>} dismissOnBackdrop visible={visible} onClose={handleClose} title={step === 'success' ? "You're subscribed!" : 'Stay updated'}>
      <View className="items-center gap-[16px]">
          {step === 'success' ? (
            <>
              <View className="h-[48px] w-[48px] items-center justify-center rounded-full border-2 border-success">
                <Text className="text-[24px] text-success">✓</Text>
              </View>
              <DialogText className="px-[8px] text-center">
                Thank you for subscribing. You&apos;ll receive the latest Privacy Pools updates
                directly in your inbox.
              </DialogText>
            </>
          ) : step === 'loading' ? (
            <>
              <ProgressIndicator />
              <DialogText tone="muted">Subscribing...</DialogText>
            </>
          ) : (
            <>

              <DialogText className="px-[8px] text-center">
                Subscribe for the latest privacy pool updates, features, and security announcements.
              </DialogText>

              <TextField comfortable
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  setError((e) => (e === CAPTCHA_LOAD_ERROR ? e : null));
                }}
                placeholder="Enter your email address"
                accessibilityLabel="Email address"
                invalid={!!error}
              />

              {error && (
                <DialogText tone="danger" className="self-start">
                  {error}
                </DialogText>
              )}

              {/* Turnstile captcha — View ref is a DOM element on RN Web */}
              {Platform.OS === 'web' && TURNSTILE_SITE_KEY ? (
                <View
                  ref={setCaptchaNode}
                  className="min-h-[65px] w-full items-center justify-center"
                />
              ) : null}


              <DialogText tone="muted" className="text-center">
                We respect your privacy. Unsubscribe at any time.
              </DialogText>
            </>
          )}
      </View>
    </UtilityDialog>
  );
}

/** Whether `url` resolves to this page's origin; never on a device, which has no page. */
function sameOrigin(url: string): boolean {
  if (typeof location === 'undefined') return false;
  try {
    return new URL(url, location.href).origin === location.origin;
  } catch {
    return false;
  }
}
