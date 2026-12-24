(function () {
  'use strict';

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  var copyButtons = document.querySelectorAll('.copy-btn[data-copy]');
  Array.prototype.forEach.call(copyButtons, function (btn) {
    var original = btn.textContent;
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('data-copy'));
      if (!target) return;
      copyText(target.innerText).then(function (ok) {
        btn.textContent = ok ? '已复制' : '复制失败';
        window.setTimeout(function () {
          btn.textContent = original;
        }, 1600);
      });
    });
  });

  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('.prose section[id]'));

  if (tocLinks.length && sections.length) {
    var linkById = {};
    tocLinks.forEach(function (a) {
      linkById[a.getAttribute('href').slice(1)] = a;
    });

    var setActive = function (id) {
      tocLinks.forEach(function (a) {
        var active = a === linkById[id];
        a.classList.toggle('active', active);
        if (active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    };

    var ticking = false;
    var update = function () {
      ticking = false;
      var current = sections[0];
      for (var i = 0; i < sections.length; i += 1) {
        if (sections[i].getBoundingClientRect().top <= 140) current = sections[i];
      }
      if (current) setActive(current.id);
    };

    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });

    window.addEventListener('resize', update, { passive: true });
    update();
  }
})();
