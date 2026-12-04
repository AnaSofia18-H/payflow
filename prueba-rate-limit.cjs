const BASE = 'http://localhost:3000/api';

async function login(email) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'Clave123*'
    })
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(`Login ${email}: ${res.status}`);
  }

  return data.access_token;
}

async function transferir(token, destino) {
  const res = await fetch(
    `${BASE}/transacciones/transferencia`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        cuentaDestinoId: destino,
        monto: 1000
      })
    }
  );

  return {
    codigo: res.status,
    espera: res.headers.get('retry-after'),
    respuesta: await res.json()
  };
}

async function prueba() {
  const laura = await login('laura@example.com');
  const pedro = await login('pedro.rate@example.com');

  console.log('=== PRUEBA RATE LIMIT ===');

  let resultado;

  for (let i = 1; i <= 6; i++) {
    resultado = await transferir(laura, 2);
    console.log(`Laura - Intento ${i}:`, resultado.codigo);
  }

  const resultadoPedro = await transferir(pedro, 9);
  const confirmarLaura = await transferir(laura, 2);

  console.log('Pedro:', resultadoPedro);
  console.log('Laura sigue bloqueada:', confirmarLaura.codigo);

  if (
    resultado.codigo === 429 &&
    confirmarLaura.codigo === 429 &&
    (resultadoPedro.codigo === 201 ||
      (resultadoPedro.codigo === 400 &&
        resultadoPedro.respuesta.message?.includes('Saldo insuficiente')))
  ) {
    console.log('PRUEBA APROBADA: Limites independientes');
  } else {
    console.log('PRUEBA NO CONCLUYENTE');
  }
}

prueba().catch(console.error);