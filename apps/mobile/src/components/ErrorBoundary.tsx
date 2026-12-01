import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan tak terduga.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = () => {
    try {
      localStorage.removeItem('monopoli_nusantara_save_v1');
      localStorage.removeItem('monopoli_nusantara_profile_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full bg-[#0C1917] bg-nusantara-batik text-white flex items-center justify-center p-6">
          <div
            role="alert"
            className="max-w-md w-full rounded-3xl bg-[#132623]/95 border border-amber-400/40 p-6 text-center shadow-2xl space-y-4"
          >
            <div className="text-xs uppercase tracking-widest font-extrabold text-amber-300">
              Monopoli Nusantara 3D
            </div>
            <h1 className="font-display text-2xl font-bold text-white">Oops, Layar Perlu Dimuat Ulang</h1>
            <p className="text-xs text-emerald-100/80 leading-relaxed">{this.state.message}</p>
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-lg"
              >
                Muat Ulang Game
              </button>
              <button
                type="button"
                onClick={this.handleReset}
                className="px-5 py-2.5 rounded-2xl bg-[#0C1917] hover:bg-[#19332F] border border-white/15 text-slate-200 font-semibold text-sm"
              >
                Reset Save &amp; Muat Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
