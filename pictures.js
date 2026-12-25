/* Samatar Studios · the picture list.
   One line per picture. This is the only file to touch when pictures change.

   P('Name', 'camera file', 'photo address')         a portrait
   B('Shoot name', [ ['camera file', 'photo address'], … ])   a brand shoot
   T('camera file', 'photo address')                 a travel picture

   The photo address is a file in the photos folder (photos/portraits/polo-g.jpg)
   or any full https address. Leave it empty and the frame shows a name card
   until a photo is hung.
   Optional last argument: the shape as width / height (default 2 / 3, upright). */

(function () {
  var rooms = { portraits: [], brands: [], travel: [] };
  /* a lighter copy for phones sits beside each photo in these folders: p01.jpg and p01-s.jpg */
  function lite(src) { return /^photos\/(portraits\/p\d\d|brands\/b\d-\d|travel\/t\d\d)\.jpg$/.test(src || '') ? src.replace('.jpg', '-s.jpg') : ''; }
  /* and a large copy for the moment you step up to one picture: p01-l.jpg, b1-1-l.jpg (travel has none yet) */
  function big(src) { return /^photos\/(portraits\/p\d\d|brands\/b\d-\d)\.jpg$/.test(src || '') ? src.replace('.jpg', '-l.jpg') : ''; }
  function P(title, file, src, ratio) { rooms.portraits.push({ title: title, file: file, src: src || '', small: lite(src), large: big(src), ratio: ratio || 2 / 3 }); }
  function B(shoot, list) {
    rooms.brands.push({ title: shoot, pictures: list.map(function (p) { return { file: p[0], src: p[1] || '', small: lite(p[1]), large: big(p[1]), ratio: p[2] || 2 / 3 }; }) });
  }
  function T(file, src, ratio) { rooms.travel.push({ title: '', file: file, src: src || '', small: lite(src), ratio: ratio || 2 / 3 }); }

  /* ───────────── portraits (left room) ───────────── */
  P('Lil Uzi Vert', 'UZI CLEAN-min', 'photos/portraits/p01.jpg');
  P('Aminé', 'Aminé-min', 'photos/portraits/p02.jpg');
  P('Jhorrmountain', 'DSC03684', 'photos/portraits/p03.jpg');
  P('Central Cee', 'DSC01986-Enhanced-SR-min-2', 'photos/portraits/p04.jpg');
  P('roselilah', 'DSC05690', 'photos/portraits/p05.jpg');
  P('Westside Gunn', 'Westside Gunn-min', 'photos/portraits/p06.jpg');
  P('Bokoesam', 'DSC05347', 'photos/portraits/p07.jpg');
  P('Polo G', 'DSC01971', 'photos/portraits/p08.jpg');
  P('Burna Boy', 'DSC07753 rework', 'photos/portraits/p09.jpg');
  P('Naaz', 'DSC04497-min', 'photos/portraits/p10.jpg');
  P('MHD', 'DSC04675-min', 'photos/portraits/p11.jpg');
  P('OCS', 'DSC01542', 'photos/portraits/p12.jpg');
  P('Freeze Corleone', 'Freeze Corleone', 'photos/portraits/p13.jpg');
  P('Ronnie Flex', 'DSC01751-min', 'photos/portraits/p14.jpg');
  P('Dopebwoy', 'DSC03077', 'photos/portraits/p15.jpg');
  P('Rick Ross', 'Rick Ross', 'photos/portraits/p16.jpg');
  P('DYSTINCT', 'DSC04983', 'photos/portraits/p17.jpg');
  P('Adje', 'DSC04769', 'photos/portraits/p18.jpg');
  P('Roets', 'DSC09957', 'photos/portraits/p19.jpg');
  P('Hef', 'DSC01758-min', 'photos/portraits/p20.jpg');

  /* ───────────── brands (middle room) ───────────── */
  B('RING MAGAZINE', [['DSC03532', 'photos/brands/b1-1.jpg'], ['DSC03375', 'photos/brands/b1-2.jpg'], ['DSC03601', 'photos/brands/b1-3.jpg'], ['DSC03629-min', 'photos/brands/b1-4.jpg'], ['DSC03506', 'photos/brands/b1-5.jpg'], ['DSC03349', 'photos/brands/b1-6.jpg']]);
  B('PUMA', [['DSC08997-min', 'photos/brands/b2-1.jpg'], ['DSC09030', 'photos/brands/b2-2.jpg'], ['DSC08848', 'photos/brands/b2-3.jpg'], ['DSC08800', 'photos/brands/b2-4.jpg'], ['DSC09064', 'photos/brands/b2-5.jpg'], ['DSC09136', 'photos/brands/b2-6.jpg']]);
  B('ZIGGO SPORT: KICK ‘T MET', [['DSC00773-min', 'photos/brands/b3-1.jpg'], ['DSC00223-min', 'photos/brands/b3-2.jpg', 3 / 2], ['DSC07717-min', 'photos/brands/b3-3.jpg'], ['DSC00518-min', 'photos/brands/b3-4.jpg', 3 / 2], ['DSC00395-min', 'photos/brands/b3-5.jpg'], ['DSC07710-min', 'photos/brands/b3-6.jpg']]);
  B('COMPLEX NL x REEBOK', [['DSC07515-min', 'photos/brands/b4-1.jpg'], ['DSC05327-min', 'photos/brands/b4-2.jpg'], ['DSC05922-min', 'photos/brands/b4-3.jpg'], ['DSC07295-min', 'photos/brands/b4-4.jpg'], ['DSC05377-min', 'photos/brands/b4-5.jpg'], ['DSC06407-min', 'photos/brands/b4-6.jpg']]);
  B('ISAK DOUAH', [['DSC04469', 'photos/brands/b5-1.jpg'], ['DSC04900', 'photos/brands/b5-2.jpg'], ['DSC04997', 'photos/brands/b5-3.jpg'], ['DSC05106', 'photos/brands/b5-4.jpg'], ['DSC04699', 'photos/brands/b5-5.jpg'], ['DSC05183', 'photos/brands/b5-6.jpg']]);
  B('DAN3', [['DSC06950', 'photos/brands/b6-1.jpg'], ['DSC05521-min', 'photos/brands/b6-2.jpg'], ['DSC06859-min', 'photos/brands/b6-3.jpg'], ['DSC05448-min', 'photos/brands/b6-4.jpg'], ['DSC07081-min', 'photos/brands/b6-5.jpg'], ['DSC07256-min', 'photos/brands/b6-6.jpg']]);

  /* ───────────── travel (right room) ───────────── */
  T('DSC00648-min', 'photos/travel/t01.jpg');
  T('6AE60700-9206-49C8-8022-1C863CB01DA7', 'photos/travel/t02.jpg', 9 / 16);
  T('599479A2-718B-4EC7-997A-EB60F7249CBA', 'photos/travel/t03.jpg', 9 / 16);
  T('DSC03876', 'photos/travel/t04.jpg');
  T('DSC01439-min', 'photos/travel/t05.jpg');
  T('DSC04236', 'photos/travel/t06.jpg');
  T('DSC04119', 'photos/travel/t07.jpg');
  T('DSC04313', 'photos/travel/t08.jpg');
  T('1.AQYX8667', 'photos/travel/t09.jpg', 3 / 4);
  T('DSC01601-min', 'photos/travel/t10.jpg');
  T('1.JDDJ8748', 'photos/travel/t11.jpg', 3 / 4);
  T('DSC01347', 'photos/travel/t12.jpg');
  T('DSC08863-2', 'photos/travel/t13.jpg');
  T('DSC02441', 'photos/travel/t14.jpg');
  T('DSC03029', 'photos/travel/t15.jpg');
  T('DSC01043-min', 'photos/travel/t16.jpg');
  T('DSC03261', 'photos/travel/t17.jpg');
  T('DSC09034', 'photos/travel/t18.jpg');
  T('WhatsApp Image 2020-07-23 at 23.07.28', 'photos/travel/t19.jpg');
  T('DSC02382', 'photos/travel/t20.jpg');

  window.SAMATAR = {
    studio: {
      name: 'Samatar Studios',
      email: 'info@samatarstudios.com',
      instagram: 'n.samatar'
    },
    /* the four photographs in the display windows on the street, left to right */
    windows: ['portraits/p08.jpg', 'portraits/p09.jpg', 'brands/b2-1.jpg', 'travel/t03.jpg'],
    rooms: rooms
  };
})();
