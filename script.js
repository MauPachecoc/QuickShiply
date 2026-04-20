// CONFIGURACIÓN DEL MAPA
let map = L.map('map').setView([20.9674, -89.5926], 13);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap',
  maxZoom: 19
}).addTo(map);

// ESTADO DE LA APLICACIÓN
let puntoInicio = null; // { dir, coords }
let paradas = []; // Array de { dir, coords, id }
let markers = {
  inicio: null,
  paradas: [],
  ruta: null
};

let sortableInstance = null;
let nextId = 1;

// ICONOS PERSONALIZADOS
const iconInicio = L.divIcon({
  html: '<i class="fas fa-flag-checkered" style="color: #27ae60; font-size: 24px;"></i>',
  className: 'custom-marker-icon',
  iconSize: [30, 30],
  iconAnchor: [15, 30],
  popupAnchor: [0, -30]
});

const iconParada = L.divIcon({
  html: '<i class="fas fa-map-pin" style="color: #e74c3c; font-size: 20px;"></i>',
  className: 'custom-marker-icon',
  iconSize: [25, 25],
  iconAnchor: [12, 25],
  popupAnchor: [0, -25]
});

// INICIALIZACIÓN
document.addEventListener('DOMContentLoaded', () => {
  console.log('🚀 QuickRoute PRO inicializado');
  inicializarAutocompletado('startInput', 'startSuggestions', true);
  inicializarAutocompletado('stopInput', 'stopSuggestions', false);
  inicializarSortable();
});

function inicializarSortable() {
  const list = document.getElementById('stopsList');
  sortableInstance = new Sortable(list, {
    animation: 150,
    handle: '.stop-item',
    ghostClass: 'dragging',
    onEnd: function() {
      actualizarOrdenParadas();
      actualizarNumerosParadas();
    }
  });
}

// AUTOCOMPLETADO
function inicializarAutocompletado(inputId, suggestionsId, esInicio) {
  const input = document.getElementById(inputId);
  const suggestions = document.getElementById(suggestionsId);
  let timeout;

  input.addEventListener('input', () => {
    clearTimeout(timeout);
    const query = input.value.trim();

    if (query.length < 3) {
      suggestions.innerHTML = '';
      return;
    }

    timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=mx`,
          { 
            headers: { 
              "Accept": "application/json",
              "User-Agent": "QuickRoutePRO/1.0"
            } 
          }
        );
        
        const data = await res.json();
        suggestions.innerHTML = '';

        if (data.length === 0) {
          suggestions.innerHTML = '<div style="padding: 10px; color: #94a3b8;">No se encontraron resultados</div>';
          return;
        }

        data.forEach(item => {
          const div = document.createElement('div');
          div.textContent = item.display_name;
          div.onclick = () => {
            input.value = item.display_name;
            suggestions.innerHTML = '';
            
            const coords = {
              lat: parseFloat(item.lat),
              lon: parseFloat(item.lon)
            };
            
            console.log('📍 Coordenadas seleccionadas:', coords);
            
            if (esInicio) {
              establecerPuntoInicio(item.display_name, coords);
            } else {
              agregarParadaConCoords(item.display_name, coords);
            }
          };
          suggestions.appendChild(div);
        });
      } catch (error) {
        console.error('Error en autocompletado:', error);
        suggestions.innerHTML = '<div style="padding: 10px; color: #ef4444;">Error al buscar direcciones</div>';
      }
    }, 400);
  });
}

// GESTIÓN DEL PUNTO DE INICIO
function establecerPuntoInicio(dir, coords) {
  console.log('🏁 Estableciendo punto de inicio:', dir, coords);
  
  puntoInicio = { dir, coords };
  
  // Actualizar UI
  document.getElementById('startPlaceholder').style.display = 'none';
  document.getElementById('startInfo').style.display = 'flex';
  document.getElementById('startAddress').textContent = dir.split(',')[0];
  
  // Actualizar marcador
  if (markers.inicio) {
    map.removeLayer(markers.inicio);
  }
  
  markers.inicio = L.marker([coords.lat, coords.lon], { icon: iconInicio })
    .addTo(map)
    .bindPopup(`<b>🏁 PUNTO DE INICIO</b><br>${dir}`)
    .openPopup();
  
  map.setView([coords.lat, coords.lon], 15);
  
  mostrarToast('✅ Punto de inicio establecido');
}

function usarUbicacionComoInicio() {
  if (!navigator.geolocation) {
    mostrarToast('❌ Geolocalización no soportada', 'error');
    return;
  }
  
  mostrarToast('📍 Obteniendo ubicación...');
  
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const coords = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude
      };
      
      console.log('📍 Ubicación GPS obtenida:', coords);
      
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lon}`,
          { 
            headers: { 
              "Accept": "application/json",
              "User-Agent": "QuickRoutePRO/1.0"
            } 
          }
        );
        
        const data = await res.json();
        const dir = data.display_name || 'Mi ubicación actual';
        
        establecerPuntoInicio(dir, coords);
        document.getElementById('startInput').value = dir;
        mostrarToast('✅ Ubicación GPS establecida');
      } catch (error) {
        console.error('Error en geocodificación inversa:', error);
        establecerPuntoInicio('Mi ubicación actual', coords);
        mostrarToast('✅ Ubicación GPS establecida');
      }
    },
    (error) => {
      console.error('Error de geolocalización:', error);
      mostrarToast('❌ No se pudo obtener la ubicación', 'error');
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function cambiarInicio() {
  document.getElementById('startPlaceholder').style.display = 'flex';
  document.getElementById('startInfo').style.display = 'none';
  document.getElementById('startInput').value = '';
  
  if (markers.inicio) {
    map.removeLayer(markers.inicio);
    markers.inicio = null;
  }
  
  puntoInicio = null;
  mostrarToast('🔄 Punto de inicio eliminado');
}

// GESTIÓN DE PARADAS
function agregarParada() {
  const input = document.getElementById('stopInput');
  const dir = input.value.trim();
  
  if (!dir) {
    mostrarToast('⚠️ Ingresa una dirección', 'warning');
    return;
  }
  
  mostrarToast('🔍 Buscando dirección...');
  
  geocodificarDireccion(dir).then(coords => {
    if (coords) {
      agregarParadaConCoords(dir, coords);
      input.value = '';
      document.getElementById('stopSuggestions').innerHTML = '';
    } else {
      mostrarToast('❌ Dirección no encontrada', 'error');
    }
  });
}

function agregarParadaConCoords(dir, coords) {
  console.log('📍 Agregando parada:', dir, coords);
  
  const id = nextId++;
  const parada = { id, dir, coords };
  
  paradas.push(parada);
  agregarParadaALista(parada);
  agregarMarkerParada(parada);
  
  actualizarContadorParadas();
  mostrarToast(`📍 Parada añadida: ${dir.split(',')[0]}`);
}

function agregarParadaALista(parada) {
  const list = document.getElementById('stopsList');
  const li = document.createElement('li');
  li.className = 'stop-item';
  li.dataset.id = parada.id;
  
  li.innerHTML = `
    <div class="stop-number">${paradas.length}</div>
    <div class="stop-content">
      <div class="stop-address">${parada.dir.split(',')[0]}</div>
      <div class="stop-coords">${parada.coords.lat.toFixed(4)}, ${parada.coords.lon.toFixed(4)}</div>
    </div>
    <div class="stop-actions">
      <button onclick="centrarEnParada(${parada.id})" title="Centrar en mapa">
        <i class="fas fa-crosshairs"></i>
      </button>
      <button onclick="eliminarParada(${parada.id})" title="Eliminar">
        <i class="fas fa-trash"></i>
      </button>
    </div>
  `;
  
  list.appendChild(li);
}

function agregarMarkerParada(parada) {
  const marker = L.marker([parada.coords.lat, parada.coords.lon], { icon: iconParada })
    .addTo(map)
    .bindPopup(`<b>📍 PARADA ${paradas.length}</b><br>${parada.dir}`)
    .openPopup();
  
  marker.paradaId = parada.id;
  markers.paradas.push(marker);
  
  // Ajustar vista para mostrar la nueva parada
  if (puntoInicio) {
    const bounds = L.latLngBounds([
      [puntoInicio.coords.lat, puntoInicio.coords.lon],
      [parada.coords.lat, parada.coords.lon]
    ]);
    map.fitBounds(bounds, { padding: [50, 50] });
  } else {
    map.setView([parada.coords.lat, parada.coords.lon], 15);
  }
}

function eliminarParada(id) {
  const index = paradas.findIndex(p => p.id === id);
  if (index === -1) return;
  
  const paradaEliminada = paradas[index];
  paradas.splice(index, 1);
  
  // Eliminar elemento de la lista
  const li = document.querySelector(`[data-id="${id}"]`);
  if (li) li.remove();
  
  // Eliminar marcador
  const markerIndex = markers.paradas.findIndex(m => m.paradaId === id);
  if (markerIndex !== -1) {
    map.removeLayer(markers.paradas[markerIndex]);
    markers.paradas.splice(markerIndex, 1);
  }
  
  actualizarNumerosParadas();
  actualizarContadorParadas();
  mostrarToast(`🗑️ Parada eliminada: ${paradaEliminada.dir.split(',')[0]}`);
}

function centrarEnParada(id) {
  const parada = paradas.find(p => p.id === id);
  if (parada) {
    map.setView([parada.coords.lat, parada.coords.lon], 16);
    
    // Abrir popup del marcador
    const marker = markers.paradas.find(m => m.paradaId === id);
    if (marker) marker.openPopup();
    
    mostrarToast(`📍 Centrado en: ${parada.dir.split(',')[0]}`);
  }
}

function actualizarOrdenParadas() {
  const items = document.querySelectorAll('.stop-item');
  const nuevasParadas = [];
  
  items.forEach(item => {
    const id = parseInt(item.dataset.id);
    const parada = paradas.find(p => p.id === id);
    if (parada) nuevasParadas.push(parada);
  });
  
  paradas = nuevasParadas;
  console.log('📋 Orden de paradas actualizado:', paradas.map(p => p.dir.split(',')[0]));
}

function actualizarNumerosParadas() {
  const items = document.querySelectorAll('.stop-item');
  items.forEach((item, index) => {
    const numberDiv = item.querySelector('.stop-number');
    if (numberDiv) numberDiv.textContent = index + 1;
  });
}

function actualizarContadorParadas() {
  document.getElementById('stopCounter').textContent = paradas.length;
}

// OPTIMIZACIÓN DE RUTA
function optimizarTodasLasParadas() {
  if (paradas.length < 2) {
    mostrarToast('⚠️ Necesitas al menos 2 paradas para optimizar', 'warning');
    return;
  }
  
  if (!puntoInicio) {
    mostrarToast('⚠️ Establece un punto de inicio primero', 'warning');
    return;
  }
  
  mostrarToast('🧠 Optimizando ruta...');
  
  const todasParadas = [puntoInicio, ...paradas];
  const rutaOptimizada = optimizarRutaVecinoMasCercano(todasParadas);
  
  // El primer elemento es el inicio, el resto son paradas optimizadas
  const nuevasParadas = rutaOptimizada.slice(1);
  
  // Reconstruir la lista en el orden optimizado
  paradas = nuevasParadas;
  
  // Reconstruir UI
  const list = document.getElementById('stopsList');
  list.innerHTML = '';
  paradas.forEach(p => agregarParadaALista(p));
  
  console.log('🧠 Ruta optimizada:', paradas.map(p => p.dir.split(',')[0]));
  mostrarToast('✅ Ruta optimizada por algoritmo de vecino más cercano');
}

function optimizarRutaVecinoMasCercano(puntos) {
  if (puntos.length <= 2) return puntos;
  
  let ruta = [puntos[0]];
  let restantes = puntos.slice(1);
  
  while (restantes.length > 0) {
    const ultimo = ruta[ruta.length - 1];
    let indiceMasCercano = 0;
    let distanciaMinima = calcularDistancia(ultimo.coords, restantes[0].coords);
    
    for (let i = 1; i < restantes.length; i++) {
      const distancia = calcularDistancia(ultimo.coords, restantes[i].coords);
      if (distancia < distanciaMinima) {
        distanciaMinima = distancia;
        indiceMasCercano = i;
      }
    }
    
    ruta.push(restantes[indiceMasCercano]);
    restantes.splice(indiceMasCercano, 1);
  }
  
  return ruta;
}

function calcularDistancia(a, b) {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const lat1 = a.lat * Math.PI / 180;
  const lat2 = b.lat * Math.PI / 180;
  
  const aa = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.sin(dLon/2) * Math.sin(dLon/2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(aa), Math.sqrt(1-aa));
  
  return R * c;
}

// CÁLCULO DE RUTA - CORREGIDO
async function calcularRutaCompleta() {
  if (!puntoInicio) {
    mostrarToast('❌ Establece un punto de inicio', 'error');
    return;
  }
  
  if (paradas.length === 0) {
    mostrarToast('❌ Añade al menos una parada', 'error');
    return;
  }
  
  const puntosRuta = [puntoInicio, ...paradas];
  
  console.log('🗺️ Calculando ruta con puntos:', puntosRuta.map(p => p.coords));
  
  mostrarToast('🔄 Calculando ruta óptima...');
  
  try {
    const exito = await dibujarRuta(puntosRuta);
    
    if (exito) {
      // Actualizar resumen
      const distanciaTotal = await calcularDistanciaTotal(puntosRuta);
      const tiempoEstimado = Math.round(distanciaTotal * 3); // Estimación 20 km/h = 3 min/km
      
      document.getElementById('totalDistance').textContent = `${distanciaTotal.toFixed(2)} km`;
      document.getElementById('totalTime').textContent = `${tiempoEstimado} min`;
      document.getElementById('totalStops').textContent = paradas.length;
      document.getElementById('routeSummary').style.display = 'block';
      
      mostrarToast(`✅ Ruta calculada: ${distanciaTotal.toFixed(2)} km, ~${tiempoEstimado} min`);
    }
  } catch (error) {
    console.error('Error al calcular ruta:', error);
    mostrarToast('❌ Error al calcular la ruta. Intenta de nuevo.', 'error');
  }
}

async function dibujarRuta(puntos) {
  // Eliminar ruta anterior
  if (markers.ruta) {
    map.removeLayer(markers.ruta);
    markers.ruta = null;
  }
  
  if (puntos.length < 2) {
    console.warn('⚠️ Se necesitan al menos 2 puntos para dibujar una ruta');
    return false;
  }
  
  try {
    // Intentar con OSRH (más confiable)
    const coordenadas = puntos.map(p => `${p.coords.lon},${p.coords.lat}`).join(';');
    
    console.log('🚗 Intentando con OSRH:', coordenadas);
    
    const res = await fetch(
      `https://routing.openstreetmap.de/routed-car/route/v1/driving/${coordenadas}?overview=full&geometries=geojson`
    );
    
    if (!res.ok) {
      throw new Error(`HTTP error! status: ${res.status}`);
    }
    
    const data = await res.json();
    
    console.log('📡 Respuesta OSRH:', data);
    
    if (!data.routes || data.routes.length === 0) {
      throw new Error('No se encontraron rutas');
    }
    
    const ruta = data.routes[0];
    
    // Dibujar la ruta en el mapa
    markers.ruta = L.geoJSON(ruta.geometry, {
      style: { 
        color: '#3498db', 
        weight: 5, 
        opacity: 0.8,
        lineCap: 'round',
        lineJoin: 'round'
      }
    }).addTo(map);
    
    // Ajustar vista para mostrar toda la ruta
    const bounds = L.latLngBounds(puntos.map(p => [p.coords.lat, p.coords.lon]));
    map.fitBounds(bounds, { padding: [50, 50] });
    
    console.log('✅ Ruta dibujada exitosamente con OSRH');
    
    // Actualizar estadísticas con datos reales
    document.getElementById('totalDistance').textContent = `${(ruta.distance / 1000).toFixed(2)} km`;
    document.getElementById('totalTime').textContent = `${Math.round(ruta.duration / 60)} min`;
    document.getElementById('totalStops').textContent = paradas.length;
    document.getElementById('routeSummary').style.display = 'block';
    
    return true;
    
  } catch (error) {
    console.error('❌ OSRH falló, intentando GraphHopper...');
    
    // Intentar con GraphHopper como segunda opción
    try {
      return await dibujarRutaGraphHopper(puntos);
    } catch (error2) {
      console.error('❌ GraphHopper también falló:', error2);
      
      // Último recurso: mostrar líneas rectas
      console.log('📏 Usando fallback de líneas rectas');
      
      const latlngs = puntos.map(p => [p.coords.lat, p.coords.lon]);
      
      markers.ruta = L.polyline(latlngs, {
        color: '#e74c3c',
        weight: 3,
        opacity: 0.6,
        dashArray: '10, 10'
      }).addTo(map);
      
      // Ajustar vista
      const bounds = L.latLngBounds(latlngs);
      map.fitBounds(bounds, { padding: [50, 50] });
      
      // Calcular distancia en línea recta
      const distanciaTotal = await calcularDistanciaTotal(puntos);
      const tiempoEstimado = Math.round(distanciaTotal * 3);
      
      document.getElementById('totalDistance').textContent = `${distanciaTotal.toFixed(2)} km (aprox)`;
      document.getElementById('totalTime').textContent = `~${tiempoEstimado} min`;
      document.getElementById('totalStops').textContent = paradas.length;
      document.getElementById('routeSummary').style.display = 'block';
      
      mostrarToast('⚠️ Ruta en línea recta - Sin conexión a servidores de ruteo', 'warning');
      return true;
    }
  }
}

// Función alternativa con GraphHopper
async function dibujarRutaGraphHopper(puntos) {
  console.log('🚗 Intentando con GraphHopper...');
  
  // GraphHopper requiere un formato diferente
  const points = puntos.map(p => [p.coords.lon, p.coords.lat]);
  
  const body = {
    points: points,
    profile: "car",
    locale: "es",
    instructions: false,
    points_encoded: false
  };
  
  const res = await fetch('https://graphhopper.com/api/1/route?key=', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
  
  if (!res.ok) {
    throw new Error(`GraphHopper error: ${res.status}`);
  }
  
  const data = await res.json();
  
  if (!data.paths || data.paths.length === 0) {
    throw new Error('No se encontraron rutas en GraphHopper');
  }
  
  const path = data.paths[0];
  
  // Convertir coordenadas de GraphHopper a GeoJSON
  const coordinates = path.points.coordinates.map(coord => [coord[0], coord[1]]);
  
  markers.ruta = L.polyline(coordinates.map(c => [c[1], c[0]]), {
    color: '#3498db',
    weight: 5,
    opacity: 0.8
  }).addTo(map);
  
  // Ajustar vista
  const bounds = L.latLngBounds(puntos.map(p => [p.coords.lat, p.coords.lon]));
  map.fitBounds(bounds, { padding: [50, 50] });
  
  // Actualizar estadísticas
  document.getElementById('totalDistance').textContent = `${(path.distance / 1000).toFixed(2)} km`;
  document.getElementById('totalTime').textContent = `${Math.round(path.time / 60000)} min`;
  document.getElementById('totalStops').textContent = paradas.length;
  document.getElementById('routeSummary').style.display = 'block';
  
  console.log('✅ Ruta dibujada con GraphHopper');
  return true;
}

async function calcularDistanciaTotal(puntos) {
  let total = 0;
  for (let i = 0; i < puntos.length - 1; i++) {
    total += calcularDistancia(puntos[i].coords, puntos[i + 1].coords);
  }
  return total;
}

// GOOGLE MAPS
function generarLinkGoogleMaps() {
  if (!puntoInicio) {
    mostrarToast('❌ Establece un punto de inicio', 'error');
    return;
  }
  
  if (paradas.length === 0) {
    mostrarToast('❌ Añade al menos una parada', 'error');
    return;
  }
  
  const origen = encodeURIComponent(puntoInicio.coords.lat + ',' + puntoInicio.coords.lon);
  const destino = encodeURIComponent(paradas[paradas.length - 1].coords.lat + ',' + paradas[paradas.length - 1].coords.lon);
  
  let waypoints = '';
  if (paradas.length > 1) {
    waypoints = paradas.slice(0, -1).map(p => 
      encodeURIComponent(p.coords.lat + ',' + p.coords.lon)
    ).join('|');
  }
  
  let url = `https://www.google.com/maps/dir/?api=1&origin=${origen}&destination=${destino}`;
  if (waypoints) url += `&waypoints=${waypoints}&travelmode=driving`;
  
  console.log('🔗 Abriendo Google Maps:', url);
  window.open(url, '_blank');
  mostrarToast('🗺️ Abriendo en Google Maps...');
}

// LIMPIEZA
function limpiarTodo() {
  if (!confirm('¿Estás seguro de limpiar todo?')) return;
  
  puntoInicio = null;
  paradas = [];
  nextId = 1;
  
  // Limpiar UI
  document.getElementById('startPlaceholder').style.display = 'flex';
  document.getElementById('startInfo').style.display = 'none';
  document.getElementById('startAddress').textContent = '';
  document.getElementById('startInput').value = '';
  document.getElementById('stopInput').value = '';
  document.getElementById('stopsList').innerHTML = '';
  document.getElementById('routeSummary').style.display = 'none';
  document.getElementById('startSuggestions').innerHTML = '';
  document.getElementById('stopSuggestions').innerHTML = '';
  
  // Limpiar marcadores
  if (markers.inicio) map.removeLayer(markers.inicio);
  markers.paradas.forEach(m => map.removeLayer(m));
  if (markers.ruta) map.removeLayer(markers.ruta);
  
  markers = { inicio: null, paradas: [], ruta: null };
  
  actualizarContadorParadas();
  map.setView([20.9674, -89.5926], 13);
  mostrarToast('🧹 Todo limpio');
}

// UTILIDADES
async function geocodificarDireccion(dir) {
  try {
    console.log('🔍 Geocodificando:', dir);
    
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(dir)}`,
      { 
        headers: { 
          "Accept": "application/json",
          "User-Agent": "QuickRoutePRO/1.0"
        } 
      }
    );
    
    const data = await res.json();
    
    if (!data.length) {
      console.warn('⚠️ No se encontraron resultados para:', dir);
      return null;
    }
    
    const coords = {
      lat: parseFloat(data[0].lat),
      lon: parseFloat(data[0].lon)
    };
    
    console.log('✅ Dirección geocodificada:', coords);
    return coords;
    
  } catch (error) {
    console.error('❌ Error en geocodificación:', error);
    return null;
  }
}

function mostrarToast(mensaje, tipo = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = mensaje;
  
  // Cambiar color según tipo
  if (tipo === 'error') {
    toast.style.background = '#ef4444';
  } else if (tipo === 'warning') {
    toast.style.background = '#f59e0b';
  } else {
    toast.style.background = '#1e293b';
  }
  
  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

function toggleMapLegend() {
  const legend = document.getElementById('mapLegend');
  legend.style.display = legend.style.display === 'none' ? 'block' : 'none';
}

// CLICK EN MAPA
map.on('click', async (e) => {
  const coords = { lat: e.latlng.lat, lon: e.latlng.lng };
  
  console.log('🖱️ Click en mapa:', coords);
  mostrarToast('🔍 Obteniendo dirección...');
  
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${coords.lat}&lon=${coords.lon}`,
      { 
        headers: { 
          "Accept": "application/json",
          "User-Agent": "QuickRoutePRO/1.0"
        } 
      }
    );
    
    const data = await res.json();
    const dir = data.display_name || 'Ubicación seleccionada';
    
    if (!puntoInicio) {
      establecerPuntoInicio(dir, coords);
      document.getElementById('startInput').value = dir;
    } else {
      agregarParadaConCoords(dir, coords);
    }
  } catch (error) {
    console.error('Error en geocodificación inversa:', error);
    
    if (!puntoInicio) {
      establecerPuntoInicio('Ubicación seleccionada', coords);
    } else {
      agregarParadaConCoords('Ubicación seleccionada', coords);
    }
  }
});

// Debug
console.log('✅ QuickRoute PRO cargado correctamente');