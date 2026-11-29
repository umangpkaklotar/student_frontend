import React from 'react';
import AttendanceCalendar from '../../components/AttendanceCalendar';

const StudentAttendance = () => (
  <div className="space-y-5">
    <div>
      <h2 className="text-lg font-bold text-slate-900">My Attendance</h2>
      <p className="text-sm text-slate-500">Read-only attendance for your active class.</p>
    </div>
    <AttendanceCalendar mode="student" />
  </div>
);

export default StudentAttendance;
