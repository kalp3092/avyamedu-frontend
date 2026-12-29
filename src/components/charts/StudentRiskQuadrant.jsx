import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell
} from 'recharts';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

export default function StudentRiskQuadrant({
  students,
  height = 300,
  attendanceThreshold = 75,
  performanceThreshold = 60
}) {
  const { t } = useTranslation();

  const data = useMemo(() => {
    if (!students || students.length === 0) return [];
    return students.map((s, idx) => ({
      name: s.name || t('charts.studentN', { n: idx + 1 }),
      attendance: s.attendance || 0,
      performance: s.performance || 0,
      initials: s.initials || s.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'ST',
      quadrant: s.attendance >= attendanceThreshold && s.performance >= performanceThreshold ? 'thriving' :
                s.attendance >= attendanceThreshold && s.performance < performanceThreshold ? 'struggling' :
                s.attendance < attendanceThreshold && s.performance >= performanceThreshold ? 'disengaged' : 'at-risk'
    }));
  }, [students, attendanceThreshold, performanceThreshold, t]);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 text-on-surface-variant font-semibold">
        {t('charts.noStudentData')}
      </div>
    );
  }

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const item = payload[0].payload;
      const quadrantNames = {
        'thriving': `🌟 ${t('charts.thriving')}`,
        'struggling': `📚 ${t('charts.struggling')}`,
        'disengaged': `💤 ${t('charts.disengaged')}`,
        'at-risk': `🚨 ${t('charts.atRisk')}`
      };
      return (
        <div className="bg-surface p-3 rounded-xl border border-outline-variant/20 shadow-lg min-w-[180px]">
          <p className="font-bold text-on-surface">{item.name}</p>
          <p className="text-sm text-on-surface-variant mt-1">
            <span className="font-medium">{t('nav.attendance')}:</span> {item.attendance}%
          </p>
          <p className="text-sm text-on-surface-variant">
            <span className="font-medium">{t('teacherDashboard.performance')}:</span> {item.performance}%
          </p>
          <p className="text-sm font-bold mt-2" style={{ color:
            item.quadrant === 'thriving' ? '#10B981' :
            item.quadrant === 'struggling' ? '#F59E0B' :
            item.quadrant === 'disengaged' ? '#8B5CF6' : '#EF4444'
          }}>
            {quadrantNames[item.quadrant]}
          </p>
        </div>
      );
    }
    return null;
  };

  const getQuadrantColor = (quadrant) => {
    switch (quadrant) {
      case 'thriving': return '#10B981';
      case 'struggling': return '#F59E0B';
      case 'disengaged': return '#8B5CF6';
      case 'at-risk': return '#EF4444';
      default: return '#64748B';
    }
  };

  return (
    <div className="w-full h-full relative">
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#E2E8F0"
          />

          <XAxis
            type="number"
            dataKey="attendance"
            domain={[0, 100]}
            name={t('charts.attendancePct')}
            nameOffset={15}
            tick={{ fontSize: 10, fill: '#94A3B8' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            tickCount={5}
            tickFormatter={(value) => `${value}%`}
          />

          <YAxis
            type="number"
            dataKey="performance"
            domain={[0, 100]}
            name={t('charts.performancePct')}
            nameOffset={-10}
            tick={{ fontSize: 10, fill: '#94A3B8' }}
            axisLine={{ stroke: '#E2E8F0' }}
            tickLine={false}
            tickCount={5}
            tickFormatter={(value) => `${value}%`}
            orientation="left"
          />

          <ReferenceLine x={attendanceThreshold} stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1} />
          <ReferenceLine y={performanceThreshold} stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1} />

          <Tooltip content={<CustomTooltip />} />

          <Scatter
            name={t('charts.studentsLabel')}
            data={data}
            shape="circle"
          >
            {data.map((entry, idx) => (
              <Cell key={idx} fill={getQuadrantColor(entry.quadrant)} />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>

      <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
        <div className="flex items-center gap-1.5 p-2 bg-emerald-50/50 rounded-lg border border-emerald-100">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span className="font-medium text-emerald-700">{t('charts.thriving')}</span>
        </div>
        <div className="flex items-center gap-1.5 p-2 bg-amber-50/50 rounded-lg border border-amber-100">
          <span className="w-2 h-2 rounded-full bg-amber-500"></span>
          <span className="font-medium text-amber-700">{t('charts.struggling')}</span>
        </div>
        <div className="flex items-center gap-1.5 p-2 bg-violet-50/50 rounded-lg border border-violet-100">
          <span className="w-2 h-2 rounded-full bg-violet-500"></span>
          <span className="font-medium text-violet-700">{t('charts.disengaged')}</span>
        </div>
        <div className="flex items-center gap-1.5 p-2 bg-red-50/50 rounded-lg border border-red-100">
          <span className="w-2 h-2 rounded-full bg-red-500"></span>
          <span className="font-medium text-red-700">{t('charts.atRisk')}</span>
        </div>
      </div>
    </div>
  );
}
