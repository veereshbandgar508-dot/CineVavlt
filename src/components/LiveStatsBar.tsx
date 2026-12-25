import { ShoppingBag, Users, Wifi } from 'lucide-react';
import { PublicStats } from '../types';

interface LiveStatsBarProps {
  stats: PublicStats;
  activeOnline: number;
}

export function LiveStatsBar({ stats, activeOnline }: LiveStatsBarProps) {
  return (
    <section
      aria-label="Live platform statistics"
      className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 pt-8"
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl bg-[#0F1117] border border-white/[0.08] p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <p className="text-xs text-slate-400">App Downloads / Users</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {stats.totalUsers.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:border-l sm:border-white/[0.08] sm:pl-6">
          <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
            <Wifi className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <p className="text-xs text-slate-400">Active Users Online</p>
            <p className="font-display text-2xl font-bold text-emerald-300 tabular-nums mt-0.5">
              {Math.max(1, activeOnline).toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 sm:border-l sm:border-white/[0.08] sm:pl-6">
          <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <p className="text-xs text-slate-400">Total Movies Sold</p>
            <p className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {stats.totalSold.toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
