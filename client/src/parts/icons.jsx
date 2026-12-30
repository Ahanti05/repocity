const PATHS = {
  fly: 'M3 12.5 21 4l-6.5 17-3-7.5z M11.5 13.5 21 4',
  drone: 'M8 10h8v4H8z M8 10 5 7 M16 10l3-3 M8 14l-3 3 M16 14l3 3 M2.5 7h5 M16.5 7h5 M2.5 17h5 M16.5 17h5',
  links: 'M6 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M18 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M12 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M10.8 7.2 7 15.8 M13.2 7.2l3.8 8.6 M8.5 18h7',
  clear: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  rain: 'M7 14a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.3 1.6A3.3 3.3 0 0 1 17.5 14 M8.5 17l-1 3 M12.5 17l-1 3 M16.5 17l-1 3',
  snow: 'M12 3v18 M4.2 7.5l15.6 9 M19.8 7.5l-15.6 9 M9.5 4.5 12 7l2.5-2.5 M9.5 19.5 12 17l2.5 2.5',
  sunrise: 'M3 18h18 M7 18a5 5 0 0 1 10 0 M12 5v4 M5.5 10l1.8 1.8 M18.5 10l-1.8 1.8',
  photo: 'M3 8h4l2-3h6l2 3h4v11H3z M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  home: 'M4 20V9l4-3v14 M8 20V11h7v9 M15 20V4h5v16 M2.5 20h19',
  still: 'M8 5v14 M16 5v14',
  move: 'M7 5l11 7-11 7z',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.3 15.3 21 21',
};
export const Icon = ({ name }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
