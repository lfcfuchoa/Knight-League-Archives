import { X } from 'lucide-react';

interface FeedbackBannerProps {
  type: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}

export function FeedbackBanner({ type, message, onDismiss }: FeedbackBannerProps) {
  const styles =
    type === 'error'
      ? 'bg-red-50 border-red-200 text-red-900'
      : type === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
        : 'bg-slate-50 border-slate-200 text-slate-800';

  const prefix = type === 'error' ? 'Erro' : type === 'success' ? 'Confirmado' : 'Nota';

  return (
    <div className={`flex items-start justify-between gap-4 border rounded-md px-4 py-2.5 text-sm ${styles}`}>
      <div>
        <span className="font-semibold mr-1.5">{prefix}:</span>
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="opacity-70 hover:opacity-100 cursor-pointer shrink-0 p-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
