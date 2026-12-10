import React from 'react';
import type { CodCalculation } from '../utils/routeOptimizer';
import {
  formatCourierFeeBadgeLabel,
  formatRupiah,
  MAX_COURIER_FEE_PER_PACKAGE,
} from '../utils/routeOptimizer';

interface CourierFeeBadgeProps {
  calc: CodCalculation;
  size?: 'xs' | 'sm';
  className?: string;
}

/**
 * Pill ringkas untuk menampilkan biaya kurir per paket (maksimal Rp 3.000 per penerima).
 */
export const CourierFeeBadge: React.FC<CourierFeeBadgeProps> = ({
  calc,
  size = 'sm',
  className = '',
}) => {
  if (calc.baseAmount <= 0) return null;

  const sizeClass =
    size === 'xs'
      ? 'text-[10px] px-2 py-0.5 rounded-md'
      : 'text-[11px] px-2.5 py-0.5 rounded-full';

  const toneClass =
    calc.isCapReachedByPerson || calc.courierFee === 0
      ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';

  const maxLabel = formatRupiah(MAX_COURIER_FEE_PER_PACKAGE);

  return (
    <span
      className={`inline-flex items-center font-bold border whitespace-nowrap ${sizeClass} ${toneClass} ${className}`}
      title={
        calc.isCapReachedByPerson || calc.courierFee === 0
          ? `Batas maksimal biaya kurir ${maxLabel} per orang sudah terpenuhi di paket lain`
          : `Biaya kurir paket ini: ${calc.formattedFee} (maks ${maxLabel}/orang)`
      }
    >
      {formatCourierFeeBadgeLabel(calc)}
    </span>
  );
};
