import { describe, it, expect } from 'vitest';
import { parseIcs, eventsOn } from '../src/core/ics';

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Lecture', 'DTSTART;TZID=America/New_York:20261201T100000', 'DTEND;TZID=America/New_York:20261201T113000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH', 'EXDATE;TZID=America/New_York:20261210T100000',
  'BEGIN:VALARM', 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=America/New_York:20261215T100000', 'SUMMARY:Lecture (room change)', 'DTSTART;TZID=America/New_York:20261215T140000', 'DTEND;TZID=America/New_York:20261215T150000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Mum\\, birthday', 'DTSTART;VALUE=DATE:20261217', 'DTEND;VALUE=DATE:20261218', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Cancelled thing', 'STATUS:CANCELLED', 'DTSTART:20261217T120000', 'DTEND:20261217T130000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:d', 'SUMMARY:Gym', 'DTSTART:20261201T180000', 'DURATION:PT45M', 'RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('ics', () => {
  const ev = parseIcs(ICS);
  it('reads repeating events, exceptions and moved occurrences', () => {
    expect(eventsOn(ev, '2026-12-03').find((e) => e.uid === 'a')).toMatchObject({ start: '10:00', end: '11:30' });
    expect(eventsOn(ev, '2026-12-10').find((e) => e.uid === 'a')).toBeUndefined();       // EXDATE
    expect(eventsOn(ev, '2026-12-15').filter((e) => e.uid === 'a')).toEqual([expect.objectContaining({ title: 'Lecture (room change)', start: '14:00' })]);
    expect(eventsOn(ev, '2026-12-14').find((e) => e.uid === 'a')).toBeUndefined();       // Monday
  });
  it('all-day, escaped text, cancelled and COUNT', () => {
    const d17 = eventsOn(ev, '2026-12-17');
    expect(d17.find((e) => e.uid === 'b')).toMatchObject({ allDay: true, title: 'Mum, birthday' });
    expect(eventsOn(ev, '2026-12-18').find((e) => e.uid === 'b')).toBeUndefined();
    expect(d17.find((e) => e.uid === 'c')).toBeUndefined();
    expect(['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07'].map((d) => !!eventsOn(ev, d).find((e) => e.uid === 'd'))).toEqual([true, true, true, false]);
    expect(eventsOn(ev, '2026-12-01').find((e) => e.uid === 'd')).toMatchObject({ start: '18:00', end: '18:45' });
  });
});
