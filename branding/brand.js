// Ajustes de marca que necesitan JavaScript. Next.js vuelve a dibujar la página al
// navegar, por eso todo se vigila con un MutationObserver.
(function () {
  var BRAND_NAME = 'Prisma CN \u00b7 Redes';

  // Reemplaza "Postiz" por el nombre de la marca en el título de la pestaña.
  function fixTitle() {
    if (document.title.indexOf('Postiz') !== -1) {
      document.title = document.title.replace(/Postiz/g, BRAND_NAME);
    }
  }

  // Agrega "Prisma" (el espacio de Prisma CN: clientes, laboratorio, ideas, reportes…)
  // al menú de la izquierda, copiando el estilo del botón "Media".
  // Es un enlace normal (no de Next.js) porque es otra aplicación.
  var ICONO_PRISMA =
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="21" viewBox="0 0 20 21" fill="none" aria-hidden="true">' +
    '<path d="M10 2.5 2.5 16.667h15L10 2.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M10 2.5v14.167M6.25 9.583h7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  function addPrismaLink() {
    if (document.querySelector('a[data-prisma-reportes]')) return;
    var media = document.querySelector('a[href="/media"]');
    if (!media) return;
    var link = media.cloneNode(true);
    link.setAttribute('href', '/reportes/marcas/');
    link.setAttribute('title', 'Espacio de Prisma CN');
    link.setAttribute('data-prisma-reportes', '');
    var partes = link.children;
    if (partes[0]) partes[0].innerHTML = ICONO_PRISMA;
    if (partes[1]) partes[1].textContent = 'Prisma';
    media.parentNode.insertBefore(link, media.nextSibling);
  }

  // "Estadísticas" de Postiz se reemplaza por la herramienta de Prisma CN, que trae
  // también lo publicado fuera de Postiz.
  function fixAnalyticsLinks() {
    var links = document.querySelectorAll('a[href="/analytics"], a[href^="/analytics?"]');
    for (var i = 0; i < links.length; i++) links[i].setAttribute('href', '/reportes/estadisticas');
  }

  // Clic en enlaces que Next.js manejaría solo (sin recargar): se fuerza la navegación normal.
  document.addEventListener(
    'click',
    function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      var href = a.getAttribute('href');
      if (href === '/reportes/estadisticas' || href === '/analytics') {
        e.preventDefault();
        e.stopPropagation();
        window.location.href = '/reportes/estadisticas';
      }
    },
    true
  );

  // "Agente": existe en el menú, pero mientras no funcione muestra "En construcción".
  function underConstruction() {
    var aviso = document.getElementById('prisma-construccion');
    if (!/^\/agents(\/|$)/.test(location.pathname)) {
      if (aviso) aviso.remove();
      return;
    }
    var menu = document.querySelector('a[href="/media"]');
    var izquierda = 0;
    if (menu) {
      var caja = menu.parentNode.getBoundingClientRect();
      if (caja.right < window.innerWidth / 2) izquierda = Math.round(caja.right);
    }
    if (!aviso) {
      aviso = document.createElement('div');
      aviso.id = 'prisma-construccion';
      aviso.setAttribute('role', 'main');
      aviso.innerHTML =
        '<div class="prisma-construccion-caja">' +
        '<img src="/prisma-brand/simbolo-dorado.png" alt="" width="64" height="66">' +
        '<h1>Agente \u00b7 En construcci\u00f3n</h1>' +
        '<p>Aqu\u00ed vivir\u00e1 el asistente de inteligencia artificial de Prisma CN: propondr\u00e1 ideas con la estrategia de cada cliente, redactar\u00e1 textos y te ayudar\u00e1 a leer las estad\u00edsticas.</p>' +
        '<p>Todav\u00eda no est\u00e1 listo. Mientras tanto, usa el Laboratorio y las Ideas.</p>' +
        '<p><a href="/reportes/marcas/">Ir al espacio de Prisma CN</a> \u00b7 <a href="/launches">Volver al calendario</a></p>' +
        '</div>';
      document.body.appendChild(aviso);
    }
    aviso.style.left = izquierda + 'px';
  }

  function apply() {
    fixTitle();
    addPrismaLink();
    fixAnalyticsLinks();
    if (/^\/analytics(\/|$)/.test(location.pathname)) location.replace('/reportes/estadisticas');
    underConstruction();
  }

  apply();
  window.addEventListener('resize', underConstruction);
  new MutationObserver(apply).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
})();
