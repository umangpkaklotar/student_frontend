import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { attendanceService } from '../services/attendanceService';
import { studentService } from '../services/studentService';
import LoadingSpinner from './LoadingSpinner';
import { formatClassLabel, formatLongDate, getErrorMessage } from '../utils/helpers';

const toMonthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const toDateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const monthFromKey = (monthKey) => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1);
};

const AttendanceCalendar = ({ mode = 'student', initialClass = null }) => {
  const isAdmin = mode === 'admin';
  const initialMonth = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }, []);

  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [classType, setClassType] = useState(initialClass || 'karate');
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [serverToday, setServerToday] = useState('');
  const [studentName, setStudentName] = useState('');
  const [enrolledClass, setEnrolledClass] = useState(initialClass);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ total: 0, present: 0, absent: 0, attendance_percentage: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState(null);
  const studentRequestRef = React.useRef(0);
  const attendanceRequestRef = React.useRef(0);

  useEffect(() => {
    if (!initialClass) return;
    setClassType((current) => (current === initialClass ? current : initialClass));
  }, [initialClass]);

  useEffect(() => {
    if (!isAdmin) return;
    const requestId = ++studentRequestRef.current;
    attendanceRequestRef.current += 1;
    setLoadingStudents(true);
    setLoading(true);
    setError('');
    setRecords([]);
    setSummary({ total: 0, present: 0, absent: 0, attendance_percentage: 0 });
    setStudentName('');
    setStudentId('');
    studentService.getAll({ status: 'active', class_type: classType })
      .then((res) => {
        if (requestId !== studentRequestRef.current) return;
        const list = res.students || [];
        setStudents(list);
        setStudentId('all');
      })
      .catch((err) => {
        if (requestId !== studentRequestRef.current) return;
        setStudents([]);
        setStudentId('all');
        setError(getErrorMessage(err, 'Unable to load students. Please try again.'));
      })
      .finally(() => {
        if (requestId === studentRequestRef.current) setLoadingStudents(false);
      });
  }, [isAdmin, classType]);

  const fetchAttendance = useCallback(async () => {
    if (isAdmin && (!studentId || loadingStudents)) {
      setLoading(false);
      setRecords([]);
      setSummary({ total: 0, present: 0, absent: 0, attendance_percentage: 0 });
      setStudentName('');
      return;
    }

    const requestId = ++attendanceRequestRef.current;
    setLoading(true);
    setError('');
    try {
      const monthKey = toMonthKey(selectedMonth);
      const [year, month] = monthKey.split('-');
      let res;
      if (isAdmin) {
        res = await attendanceService.getAdminCalendar({
          student_id: studentId,
          class_type: classType,
          year,
          month,
        });
      } else {
        res = await attendanceService.getMyAttendance({ year, month });
      }
      if (requestId !== attendanceRequestRef.current) return;

      setServerToday(res.server_today || '');
      setRecords(res.attendance || res.records || []);
      setStudentName(res.student_name || res.student?.name || '');
      setEnrolledClass(res.class_name || res.class_type || res.student?.class_type || null);
      setSummary(res.summary || { total: 0, present: 0, absent: 0, attendance_percentage: 0 });
    } catch (err) {
      if (requestId !== attendanceRequestRef.current) return;
      setError(getErrorMessage(
        err,
        'Unable to connect to the attendance server. Please check your internet connection.'
      ));
    } finally {
      if (requestId === attendanceRequestRef.current) setLoading(false);
    }
  }, [isAdmin, classType, studentId, selectedMonth, loadingStudents]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  useEffect(() => {
    const refreshCalendar = (event) => {
      const detail = event?.detail || {};
      if (detail.class_type && detail.class_type !== classType) return;
      fetchAttendance();
    };
    window.addEventListener('academyflow:attendance-updated', refreshCalendar);
    return () => window.removeEventListener('academyflow:attendance-updated', refreshCalendar);
  }, [isAdmin, classType, fetchAttendance]);

  useEffect(() => {
    if (!serverToday) return;
    const serverMonth = monthFromKey(serverToday.slice(0, 7));
    setSelectedMonth((current) => (current > serverMonth ? serverMonth : current));
  }, [serverToday]);

  const currentMonthLimit = serverToday
    ? monthFromKey(serverToday.slice(0, 7))
    : initialMonth;

  const recordMap = useMemo(() => {
    const map = {};
    records.forEach((record) => {
      const date = record.date || record.date_key;
      if (date) map[date] = record.status;
    });
    return map;
  }, [records]);

  const allStudentsDateMap = useMemo(() => {
    const recordsByDate = {};
    records.forEach((record) => {
      const date = record.date || record.date_key;
      if (!date) return;
      if (!recordsByDate[date]) recordsByDate[date] = [];
      recordsByDate[date].push(record);
    });

    return Object.fromEntries(
      Object.entries(recordsByDate).map(([date, dateRecords]) => {
        const hasAbsent = dateRecords.some((record) => record.status === 'absent');
        const presentStudentCodes = new Set(
          dateRecords
            .filter((record) => record.status === 'present')
            .map((record) => record.student_code)
            .filter(Boolean)
        );
        const allPresent = students.length > 0
          && presentStudentCodes.size === students.length
          && !hasAbsent;

        return [
          date,
          hasAbsent ? 'at_least_one_absent' : allPresent ? 'all_present' : 'no_record',
        ];
      })
    );
  }, [records, students]);

  const calendarDays = useMemo(() => {
    const year = selectedMonth.getFullYear();
    const month = selectedMonth.getMonth();
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < offset; i += 1) cells.push(null);
    for (let day = 1; day <= days; day += 1) cells.push(new Date(year, month, day));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [selectedMonth]);

  const todayKey = serverToday || toDateKey(new Date());
  const monthLabel = selectedMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const navigateMonth = (offset) => {
    const next = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + offset, 1);
    if (next > currentMonthLimit) return;
    setSelectedDate(null);
    setSelectedMonth(next);
  };

  const present = summary.present || 0;
  const absent = summary.absent || 0;
  const total = summary.total ?? (present + absent);
  const percentage = summary.attendance_percentage ?? (
    total > 0 ? Number(((present / total) * 100).toFixed(2)) : 0
  );
  const isAllStudents = isAdmin && studentId === 'all';

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="card-surface grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Class</label>
            <select value={classType} onChange={(e) => { setClassType(e.target.value); setStudentId(''); }} className="input-field">
              <option value="karate">Karate</option>
              <option value="skating">Skating</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Student</label>
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="input-field" disabled={loadingStudents}>
              {loadingStudents ? (
                <option value="">Loading students...</option>
              ) : (
                <>
                  <option value="all">All Students</option>
                  {!students.length && <option value="">No active students</option>}
                </>
              )}
              {students.map((student) => (
                <option key={student.id} value={student.id}>{student.student_id} — {student.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Total Recorded', total, 'text-indigo-600'],
          ['Present', present, 'text-emerald-600'],
          ['Absent', absent, 'text-rose-600'],
          ['Attendance', `${percentage}%`, 'text-violet-600'],
        ].map(([label, value, color]) => (
          <div key={label} className="card-surface p-4">
            <p className="text-xs font-semibold text-slate-500">{label}</p>
            <p className={`mt-2 text-2xl font-bold ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <LoadingSpinner label="Loading attendance..." />
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm"><AlertTriangle className="h-5 w-5 shrink-0" /><span>{error}</span></div>
          <button type="button" onClick={fetchAttendance} className="btn-secondary text-xs py-1.5"><RefreshCw className="h-3.5 w-3.5" />Retry</button>
        </div>
      ) : (
        <div className="card-surface p-3 sm:p-5">
          {(studentName || enrolledClass) && (
            <div className="mb-4 flex flex-wrap gap-2 text-xs font-semibold">
              {studentName && <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700">Student: {studentName}</span>}
              {enrolledClass && <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-indigo-700">Class: {formatClassLabel(enrolledClass)}</span>}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => navigateMonth(-1)} className="btn-secondary px-2.5 py-2" aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <h3 className="text-base font-bold text-slate-900">{monthLabel}</h3>
              <button type="button" onClick={() => setSelectedMonth(currentMonthLimit)} className="mt-1 text-xs font-semibold text-indigo-600">Current month</button>
            </div>
            <button type="button" onClick={() => navigateMonth(1)} disabled={selectedMonth >= currentMonthLimit} className="btn-secondary px-2.5 py-2" aria-label="Next month">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {total === 0 && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-center text-xs font-medium text-slate-500">No attendance records found.</p>
          )}

          <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2" role="grid" aria-label={monthLabel}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
              <div key={day} className="pb-1 text-center text-[10px] font-bold uppercase text-slate-400 sm:text-xs">{day}</div>
            ))}
            {calendarDays.map((date, index) => {
              if (!date) return <div key={`blank-${index}`} />;
              const dateKey = toDateKey(date);
              const future = dateKey > todayKey;
              const status = future
                ? null
                : isAllStudents
                  ? allStudentsDateMap[dateKey] || 'no_record'
                  : recordMap[dateKey];
              const today = dateKey === todayKey;
              const circleClass = status === 'present'
                ? 'bg-emerald-600 text-white'
                : status === 'absent'
                  ? 'bg-rose-600 text-white'
                  : status === 'all_present'
                    ? 'bg-emerald-600 text-white'
                    : status === 'at_least_one_absent'
                      ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700';
              const statusLabel = future
                ? 'Future date'
                : status === 'present'
                  ? 'Present'
                  : status === 'absent'
                    ? 'Absent'
                    : status === 'all_present'
                      ? 'All Present'
                      : status === 'at_least_one_absent'
                        ? 'At Least One Absent'
                        : 'No Attendance Record';

              return (
                <button
                  type="button"
                  key={dateKey}
                  disabled={future}
                  onClick={() => setSelectedDate({ dateKey, status })}
                  className={`flex min-h-12 items-center justify-center rounded-lg border border-transparent p-1 transition sm:min-h-16 ${future ? 'cursor-not-allowed opacity-45' : 'hover:border-indigo-200'} ${today ? 'ring-2 ring-indigo-500 ring-offset-1' : ''}`}
                  aria-label={`${formatLongDate(dateKey)}: ${statusLabel}`}
                >
                  <span className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold sm:h-11 sm:w-11 sm:text-sm ${circleClass}`}>
                    {date.getDate()}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap gap-4 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600">
            {isAllStudents ? (
              <>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-600" />All Present</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-blue-600" />At Least One Absent</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-slate-300" />No Attendance Record</span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-600" />Present</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-rose-600" />Absent</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-slate-300" />No Attendance Record</span>
              </>
            )}
          </div>

          {isAllStudents && records.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <h4 className="mb-3 text-sm font-bold text-slate-900">Student-wise attendance</h4>
              <div className="grid gap-2 md:grid-cols-2">
                {students.map((student) => {
                  const studentRecords = records.filter((record) =>
                    record.student_code === student.student_id
                  );
                  const presentCount = studentRecords.filter((record) => record.status === 'present').length;
                  const absentCount = studentRecords.filter((record) => record.status === 'absent').length;
                  const totalCount = presentCount + absentCount;
                  const rate = totalCount ? ((presentCount / totalCount) * 100).toFixed(2) : '0';
                  return (
                    <div key={student.id} className="rounded-lg border border-slate-200 p-3">
                      <p className="text-sm font-semibold text-slate-900">{student.student_id} — {student.name}</p>
                      <p className="mt-1 text-xs font-medium text-slate-500">
                        Total {totalCount} · <span className="text-emerald-700">Present {presentCount}</span> · <span className="text-rose-700">Absent {absentCount}</span> · <span className="text-indigo-700">Attendance {rate}%</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {selectedDate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 sm:items-center" role="dialog" aria-modal="true">
          <div className="card-surface w-full max-w-sm p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">{formatLongDate(selectedDate.dateKey)}</p>
                {studentName && <p className="mt-1 text-xs text-slate-500">Student: {studentName}</p>}
                {enrolledClass && <p className="text-xs text-slate-500">Class: {formatClassLabel(enrolledClass)}</p>}
              </div>
              <button type="button" onClick={() => setSelectedDate(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-700">
              {selectedDate.status
                ? `Status: ${
                  selectedDate.status === 'present' || selectedDate.status === 'all_present'
                    ? 'All Present'
                    : selectedDate.status === 'at_least_one_absent'
                      ? 'At Least One Absent'
                      : 'Absent'
                }`
                : 'No attendance record found for this date.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceCalendar;
