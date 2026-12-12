import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Home, RefreshCw, RotateCcw } from 'lucide-react';
import { recordTelemetryError } from '../utils/errorTelemetry';

interface GlobalErrorBoundaryProps {
  children: ReactNode;
}

interface GlobalErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

function RecoveryIllustration() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="w-24 h-24 mx-auto drop-shadow-[0_8px_24px_rgba(244,63,94,0.2)]"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="60" cy="60" r="52" fill="#18181f" stroke="#2e2e3a" strokeWidth="2" />
      <circle cx="60" cy="60" r="40" fill="url(#errGlow)" fillOpacity="0.18" />
      <path
        d="M60 32L86 78H34L60 32Z"
        fill="#271923"
        stroke="#fb7185"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M60 49V62"
        stroke="#fda4af"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="70" r="2.2" fill="#fda4af" />
      <defs>
        <radialGradient id="errGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(60 60) rotate(90) scale(40)">
          <stop stopColor="#fb7185" />
          <stop offset="1" stopColor="#fb7185" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

export class GlobalErrorBoundary extends Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  declare props: Readonly<GlobalErrorBoundaryProps>;
  declare state: GlobalErrorBoundaryState;
  declare setState: (
    updater:
      | Partial<GlobalErrorBoundaryState>
      | ((prevState: GlobalErrorBoundaryState) => Partial<GlobalErrorBoundaryState>),
    callback?: () => void
  ) => void;

  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error: Error): GlobalErrorBoundaryState {
    const msg = String(error?.message || '');
    const isChunkError =
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk');
    return {
      hasError: true,
      isChunkError,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    recordTelemetryError({
      source: 'react',
      severity: 'error',
      title: 'انهيار مكوّن واجهة (React ErrorBoundary)',
      message: error?.message || 'React render failure',
      stack: error?.stack,
      details: errorInfo?.componentStack || undefined,
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, isChunkError: false });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const { isChunkError } = this.state;

      return (
        <div
          className="min-h-[100dvh] bg-[#060608] text-zinc-100 flex items-center justify-center p-5 font-sans"
          dir="rtl"
        >
          <div className="max-w-md w-full bg-[#111116] border border-white/10 rounded-3xl p-6 sm:p-7 shadow-2xl text-center space-y-5">
            <RecoveryIllustration />

            <div className="space-y-2">
              <h1 className="text-lg font-black text-white">
                {isChunkError
                  ? 'تحتاج الصفحة إلى تحديث سريع'
                  : 'عذراً، واجه التطبيق تعثّراً مفاجئاً'}
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {isChunkError
                  ? 'يبدو أن هناك تحديثاً جديداً أو تعذر تحميل أجزاء من الصفحة. اضغط على تحديث للمتابعة بشكل سليم.'
                  : 'لم نتمكن من عرض هذه الشاشة حالياً. يمكنك المحاولة مرة أخرى أو إعادة تحميل التطبيق للعودة بسلاسة.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={isChunkError ? this.handleReload : this.handleRetry}
                className="flex-1 min-h-[46px] flex items-center justify-center gap-2 bg-[#FF1744] hover:bg-rose-600 text-white text-xs sm:text-sm font-black px-4 rounded-xl transition cursor-pointer shadow-lg shadow-rose-600/20"
              >
                {isChunkError ? <RefreshCw size={16} /> : <RotateCcw size={16} />}
                <span>{isChunkError ? 'تحديث التطبيق الآن' : 'إعادة المحاولة'}</span>
              </button>
              {!isChunkError && (
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="min-h-[46px] flex items-center justify-center gap-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs sm:text-sm font-bold px-4 rounded-xl transition cursor-pointer border border-white/10"
                >
                  <RefreshCw size={15} />
                  <span>إعادة تحميل الصفحة</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

interface ViewErrorBoundaryProps {
  children: ReactNode;
  viewName?: string;
  resetKey?: string | number;
  onGoHome?: () => void;
}

interface ViewErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ViewErrorBoundary extends Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  declare props: Readonly<ViewErrorBoundaryProps>;
  declare state: ViewErrorBoundaryState;
  declare setState: (
    updater:
      | Partial<ViewErrorBoundaryState>
      | ((prevState: ViewErrorBoundaryState) => Partial<ViewErrorBoundaryState>),
    callback?: () => void
  ) => void;

  constructor(props: ViewErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ViewErrorBoundaryState {
    const msg = String(error?.message || '');
    const isChunkError =
      msg.includes('Failed to fetch dynamically imported module') ||
      msg.includes('Importing a module script failed') ||
      msg.includes('Loading chunk');
    return {
      hasError: true,
      isChunkError,
    };
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    recordTelemetryError({
      source: 'react',
      severity: 'error',
      title: `خطأ في شاشة (${this.props.viewName || 'unknown'})`,
      message: error?.message || 'View render error',
      stack: error?.stack,
      details: errorInfo?.componentStack || undefined,
    });
  }

  render() {
    if (this.state.hasError) {
      const { isChunkError } = this.state;

      return (
        <div
          className="min-h-[75dvh] bg-[#060608] text-zinc-100 flex items-center justify-center p-5 font-sans"
          dir="rtl"
        >
          <div className="max-w-md w-full bg-[#111116] border border-white/10 rounded-3xl p-6 shadow-2xl space-y-5 text-center">
            <RecoveryIllustration />

            <div className="space-y-1.5">
              <h2 className="text-base font-black text-white">
                {isChunkError
                  ? 'تعذر فتح هذه الصفحة حالياً'
                  : 'لم نتمكن من عرض هذه الصفحة'}
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                {isChunkError
                  ? 'تحقق من اتصالك بالإنترنت أو أعد المحاولة لتحديث المحتوى.'
                  : 'حدث خلل بسيط أثناء تجهيز الصفحة. جرّب المحاولة مجدداً أو عد إلى الشاشة الرئيسية.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
              <button
                type="button"
                onClick={() => {
                  if (isChunkError && typeof window !== 'undefined') {
                    window.location.reload();
                  } else {
                    this.setState({ hasError: false, isChunkError: false });
                  }
                }}
                className="flex-1 min-h-[44px] flex items-center justify-center gap-2 bg-[#FF1744] hover:bg-rose-600 text-white text-xs font-black px-4 rounded-xl transition cursor-pointer"
              >
                {isChunkError ? <RefreshCw size={15} /> : <RotateCcw size={15} />}
                <span>{isChunkError ? 'تحديث الصفحة' : 'إعادة المحاولة'}</span>
              </button>
              {this.props.onGoHome && (
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false, isChunkError: false });
                    this.props.onGoHome?.();
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold px-4 rounded-xl transition cursor-pointer border border-white/10"
                >
                  <Home size={15} />
                  <span>العودة للرئيسية</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
