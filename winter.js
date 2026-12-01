// Christmas on the arcade: a string of twinkling lights along the top, snow that
// never stops falling, a cold moon, snowbanks along the bottom and two wreaths,
// all in the fixed background layer (.liquid-bg), behind the cards and text.
// Only when <html> has the "winter" class (set in the head: Dec 1 to Jan 1, or
// ?season=winter); otherwise this does nothing. Styles are in index.html. The
// crystal shape matches winter.js on anthonyjctsg.com and ctsg-htx.com, but this
// copy keeps the snow falling (the arcade background always moves).
(function () {
    'use strict';
    if (!document.documentElement.classList.contains('winter')) { return; }
    var layer = document.querySelector('.liquid-bg');
    if (!layer) { return; }

    function el(cls, html) {
        var d = document.createElement('div');
        d.className = cls;
        d.setAttribute('aria-hidden', 'true');
        if (html) { d.innerHTML = html; }
        layer.appendChild(d);
        return d;
    }
    function rand(min, max) { return min + Math.random() * (max - min); }

    // One arm of a crystal (pointing up from the centre of a 24x24 box) with two
    // pairs of side branches, turned six times.
    var ARM = [[[12, 12], [12, 2.4]], [[12, 6.6], [9.6, 4.4]], [[12, 6.6], [14.4, 4.4]],
               [[12, 9.2], [10.4, 7.8]], [[12, 9.2], [13.6, 7.8]]];
    var CRYSTAL = '';
    for (var k = 0; k < 6; k++) {
        var a = k * Math.PI / 3, cos = Math.cos(a), sin = Math.sin(a);
        for (var j = 0; j < ARM.length; j++) {
            for (var p = 0; p < 2; p++) {
                var px = ARM[j][p][0] - 12, py = ARM[j][p][1] - 12;
                CRYSTAL += (p ? 'L' : 'M') + (12 + px * cos - py * sin).toFixed(2) + ' ' + (12 + px * sin + py * cos).toFixed(2);
            }
        }
    }

    el('wn-moon');

    // String lights: a wire hanging in swags across the top, a bulb every ~64px
    // along it, red / green / gold / blue / white, each twinkling on its own beat.
    function lights() {
        var w = window.innerWidth;
        var swags = Math.max(2, Math.round(w / 420));
        var sag = w < 640 ? 10 : 14;
        var swagW = w / swags;
        function y(x) { return 4 + sag * Math.sin(Math.PI * ((x % swagW) / swagW)); }
        var wire = '';
        for (var x = 0; x <= w; x += 8) { wire += (x ? 'L' : 'M') + x + ' ' + y(x).toFixed(1); }
        var COLORS = ['#ff3b4e', '#33d17a', '#ffc53d', '#4aa8ff', '#fff4d6'];
        var n = Math.round(w / 64);
        var html = '<svg width="' + w + '" height="' + (sag + 10) + '"><path d="' + wire +
            '" fill="none" stroke="#1d2a22" stroke-width="2"/></svg>';
        for (var i = 0; i < n; i++) {
            var bx = (i + 0.5) * (w / n);
            var c = COLORS[i % COLORS.length];
            html += '<b style="left:' + (bx - 4.5).toFixed(1) + 'px;top:' + (y(bx) + 1).toFixed(1) + 'px;' +
                '--c:' + c + ';transform:rotate(' + Math.round(rand(-14, 14)) + 'deg);' +
                'animation-duration:' + rand(1.6, 3.4).toFixed(2) + 's;animation-delay:' + (-rand(0, 3)).toFixed(2) + 's"></b>';
        }
        return html;
    }
    // The string hangs from the bottom edge of the sticky header (which would
    // otherwise cover it).
    var header = document.querySelector('header');
    var string = el('wn-lights', lights());
    function hang() { string.style.top = (header ? header.offsetHeight : 0) + 'px'; }
    hang();
    var lastW = window.innerWidth;
    window.addEventListener('resize', function () {
        hang();
        if (Math.abs(window.innerWidth - lastW) < 40) { return; }
        lastW = window.innerWidth;
        string.innerHTML = lights();
    });

    // Snow: each flake falls in its own slot across the width, at its own depth and
    // pace, already mid-fall on load (negative delays), forever. Skipped for
    // reduced motion. Every third flake is a turning crystal, the rest soft dots.
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        var count = window.innerWidth < 640 ? 18 : 32;
        for (var i = 0; i < count; i++) {
            var depth = Math.random();
            var isCrystal = i % 3 === 0;
            var size = isCrystal ? Math.round(12 + depth * 16) : Math.round(3 + depth * 6);
            var dur = rand(14, 20) - depth * 6;
            var x = ((i + 0.2 + Math.random() * 0.6) / count) * 100;
            var s = el('wn-flake',
                '<i style="opacity:' + (0.45 + depth * 0.5).toFixed(2) + ';--sway:' + Math.round(rand(10, 30)) + 'px;' +
                    'animation-duration:' + rand(2.2, 3.8).toFixed(2) + 's">' +
                (isCrystal
                    ? '<svg viewBox="0 0 24 24" style="animation-duration:' + rand(8, 16).toFixed(2) + 's;' +
                        'animation-direction:' + (Math.random() < 0.5 ? 'normal' : 'reverse') + '">' +
                      '<path d="' + CRYSTAL + '" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>' +
                      '<circle cx="12" cy="12" r="1.6" fill="#fff"/></svg>'
                    : '<u></u>') +
                '</i>');
            s.style.left = x.toFixed(1) + '%';
            s.style.width = s.style.height = size + 'px';
            s.style.setProperty('--drift', Math.round(rand(-50, 50) * (0.6 + depth * 0.6)) + 'px');
            s.style.animationDuration = dur.toFixed(2) + 's';
            s.style.animationDelay = (-Math.random() * dur).toFixed(2) + 's';
        }
    }

    el('wn-bank');

    var WREATH = '<img src="wreath.svg" alt="">';
    el('wn-wreath wn-wreath--l', WREATH);
    el('wn-wreath wn-wreath--r', WREATH);
}());
