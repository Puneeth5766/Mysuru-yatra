import React from 'react';

/**
 * GlobalErrorBoundary (WP9 Reliability)
 * Catches unhandled runtime exceptions in React components.
 * Renders a clear, branded Mysore Yatra failure recovery screen
 * with actions to reload, return to home, and view technical stack.
 */
export default class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showStack: false
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[GlobalErrorBoundary caught an error]', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      const isKn = typeof window !== 'undefined' && localStorage.getItem('mysore_yatra_lang') === 'kn';

      return (
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-slate-100 font-sans">
          <div className="max-w-xl w-full bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-6 sm:p-10 shadow-2xl relative overflow-hidden text-center">
            {/* Mysore Royal Gold Top Banner */}
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500"></div>

            <div className="w-20 h-20 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-4xl mb-5 shadow-inner">
              👑
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
              {isKn ? 'ಮೈಸೂರು ಯಾತ್ರೆ: ಸಿಸ್ಟಂ ದೋಷ' : 'Mysore Yatra: System Interruption'}
            </h1>

            <p className="text-amber-400 font-medium text-xs sm:text-sm mt-1">
              {isKn ? 'ಅನಿರೀಕ್ಷಿತ ತಾಂತ್ರಿಕ ದೋಷ ಕಂಡುಬಂದಿದೆ' : 'An unexpected application error occurred'}
            </p>

            <p className="text-xs sm:text-sm text-slate-300 mt-4 leading-relaxed max-w-md mx-auto">
              {isKn
                ? 'ಪ್ರಯಾಣಿಕರ ಸುರಕ್ಷತೆ ಮತ್ತು ಡೇಟಾ ಸಮಗ್ರತೆಗಾಗಿ ಪುಟವನ್ನು ಮರುಲೋಡ್ ಮಾಡಿ ಅಥವಾ ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ.'
                : 'To maintain transit data integrity, please reload the application or return to the main passenger tracking portal.'}
            </p>

            {/* Action buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-8">
              <button
                onClick={this.handleReload}
                className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black rounded-xl shadow-lg transition-transform active:scale-95 cursor-pointer text-xs sm:text-sm flex items-center justify-center gap-2"
              >
                <span>🔄</span>
                <span>{isKn ? 'ಪುಟವನ್ನು ಮರುಲೋಡ್ ಮಾಡಿ' : 'Reload Application'}</span>
              </button>

              <button
                onClick={this.handleGoHome}
                className="w-full sm:w-auto px-6 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl border border-slate-700 transition-colors cursor-pointer text-xs sm:text-sm flex items-center justify-center gap-2"
              >
                <span>🏠</span>
                <span>{isKn ? 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ' : 'Return to Home'}</span>
              </button>
            </div>

            {/* Error Diagnostics Toggle */}
            <div className="mt-8 pt-5 border-t border-slate-800 text-left">
              <button
                onClick={() => this.setState({ showStack: !this.state.showStack })}
                className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                {this.state.showStack ? 'Hide Diagnostics' : 'Show Error Diagnostics'}
              </button>

              {this.state.showStack && (
                <div className="mt-3 p-3 bg-slate-950 rounded-xl border border-slate-800 font-mono text-[10.5px] text-red-400 overflow-x-auto max-h-48 text-left space-y-1">
                  <div><strong>Error:</strong> {this.state.error?.toString()}</div>
                  {this.state.errorInfo?.componentStack && (
                    <pre className="text-slate-500 whitespace-pre-wrap mt-2">
                      {this.state.errorInfo.componentStack}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
