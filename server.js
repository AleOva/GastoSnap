const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const sql = require('mssql');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' })); // Para recibir imágenes en base64 desde la app

const SECRET = process.env.JWT_SECRET || 'super_secreto_gastosnap';

// Carpeta persistente para guardar fotografías de recibos
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

// Configuración de conexión a SQL Server Express
const dbConfig = {
  user: 'sa',
  password: 'Gastosnap123!',
  server: 'localhost',
  database: 'GastoSnapDB',
  options: {
    instanceName: 'SQLEXPRESS',
    encrypt: false,
    trustServerCertificate: true
  }
};

let poolPromise;
async function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(dbConfig).catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

// Middleware Token
const auth = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Token requerido' });
  jwt.verify(token, SECRET, (err, user) => {
    if (err) return res.status(401).json({ error: 'Token inválido' });
    req.user = user;
    next();
  });
};

// Guarda una imagen base64 en /uploads y retorna su URL pública
function guardarFotoBase64(fotoDataUrl, req) {
  if (!fotoDataUrl || typeof fotoDataUrl !== 'string') return null;

  const match = fotoDataUrl.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
  if (!match) return null;

  const extRaw = match[1].toLowerCase();
  const ext = extRaw === 'jpeg' ? 'jpg' : extRaw;
  const base64Data = match[2];
  const nombreArchivo = `recibo-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
  const rutaArchivo = path.join(uploadsDir, nombreArchivo);

  fs.writeFileSync(rutaArchivo, Buffer.from(base64Data, 'base64'));

  const host = req.get('host') || 'localhost:3000';
  return `${req.protocol}://${host}/uploads/${nombreArchivo}`;
}

app.post('/auth/registro', async (req, res) => {
  try {
    const { nombre, correo, password } = req.body;
    if (!nombre || !correo || !password) {
      return res.status(422).json({ error: 'Nombre, correo y contraseña son obligatorios' });
    }

    const pool = await getPool();
    const existe = await pool.request()
      .input('correo', sql.NVarChar, correo)
      .query('SELECT Id FROM dbo.Usuarios WHERE Correo = @correo');

    if (existe.recordset.length > 0) {
      return res.status(422).json({ error: 'Correo ya existe' });
    }

    const hash = await bcrypt.hash(password, 10);
    const carne = '0901';

    await pool.request()
      .input('nombre', sql.NVarChar, nombre)
      .input('correo', sql.NVarChar, correo)
      .input('carne', sql.NVarChar, carne)
      .input('passwordHash', sql.NVarChar, hash)
      .query(`
        INSERT INTO dbo.Usuarios (Nombre, Correo, Carne, PasswordHash)
        VALUES (@nombre, @correo, @carne, @passwordHash)
      `);

    res.status(201).json({ message: 'Usuario creado' });
  } catch (err) {
    console.error('Error en /auth/registro:', err);
    res.status(500).json({ error: 'Error al registrar usuario' });
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    const { correo, password } = req.body;
    const pool = await getPool();

    const result = await pool.request()
      .input('correo', sql.NVarChar, correo)
      .query('SELECT Id, Nombre, Correo, Carne, PasswordHash FROM dbo.Usuarios WHERE Correo = @correo');

    const user = result.recordset[0];
    if (!user || !(await bcrypt.compare(password, user.PasswordHash))) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const token = jwt.sign(
      { id: user.Id, nombre: user.Nombre, carne: user.Carne },
      SECRET,
      { expiresIn: '1h' }
    );
    res.json({ token, nombre: user.Nombre, carne: user.Carne });
  } catch (err) {
    console.error('Error en /auth/login:', err);
    res.status(500).json({ error: 'Error al iniciar sesión' });
  }
});

app.post('/gastos', auth, async (req, res) => {
  try {
    const { descripcion, monto, categoria, fecha, nota, foto } = req.body;
    const montoNum = Number(monto);

    if (!descripcion || !categoria || !fecha || isNaN(montoNum) || montoNum <= 0) {
      return res.status(422).json({ error: 'Datos del gasto inválidos' });
    }

    const urlFoto = guardarFotoBase64(foto, req);
    const pool = await getPool();

    const creado = await pool.request()
      .input('usuarioId', sql.Int, Number(req.user.id))
      .input('descripcion', sql.NVarChar, descripcion)
      .input('monto', sql.Decimal(10, 2), montoNum)
      .input('categoria', sql.NVarChar, categoria)
      .input('fecha', sql.NVarChar, fecha)
      .input('nota', sql.NVarChar, nota || '')
      .input('fotoUrl', sql.NVarChar, urlFoto)
      .query(`
        INSERT INTO dbo.Gastos (UsuarioId, Descripcion, Monto, Categoria, Fecha, Nota, FotoUrl)
        OUTPUT
          INSERTED.Id AS id,
          INSERTED.UsuarioId AS userId,
          INSERTED.Descripcion AS descripcion,
          INSERTED.Monto AS monto,
          INSERTED.Categoria AS categoria,
          INSERTED.Fecha AS fecha,
          INSERTED.Nota AS nota,
          INSERTED.FotoUrl AS foto
        VALUES (@usuarioId, @descripcion, @monto, @categoria, @fecha, @nota, @fotoUrl)
      `);

    const gastoCreado = creado.recordset[0];
    gastoCreado.id = String(gastoCreado.id);
    gastoCreado.userId = String(gastoCreado.userId);
    gastoCreado.monto = Number(gastoCreado.monto);

    res.status(201).json(gastoCreado);
  } catch (err) {
    console.error('Error en POST /gastos:', err);
    res.status(500).json({ error: 'Error al guardar gasto' });
  }
});

app.get('/gastos', auth, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('usuarioId', sql.Int, Number(req.user.id))
      .query(`
        SELECT
          Id AS id,
          UsuarioId AS userId,
          Descripcion AS descripcion,
          Monto AS monto,
          Categoria AS categoria,
          Fecha AS fecha,
          Nota AS nota,
          FotoUrl AS foto
        FROM dbo.Gastos
        WHERE UsuarioId = @usuarioId
        ORDER BY Id DESC
      `);

    const misGastos = result.recordset.map((g) => ({
      ...g,
      id: String(g.id),
      userId: String(g.userId),
      monto: Number(g.monto)
    }));

    res.json(misGastos);
  } catch (err) {
    console.error('Error en GET /gastos:', err);
    res.status(500).json({ error: 'Error al obtener gastos' });
  }
});

app.delete('/gastos/:id', auth, async (req, res) => {
  try {
    const gastoId = Number(req.params.id);
    if (isNaN(gastoId)) {
      return res.status(404).json({ error: 'No encontrado' });
    }

    const pool = await getPool();
    const eliminado = await pool.request()
      .input('id', sql.Int, gastoId)
      .input('usuarioId', sql.Int, Number(req.user.id))
      .query(`
        DELETE FROM dbo.Gastos
        OUTPUT DELETED.FotoUrl AS foto
        WHERE Id = @id AND UsuarioId = @usuarioId
      `);

    if (eliminado.recordset.length === 0) {
      return res.status(404).json({ error: 'No encontrado' });
    }

    const fotoEliminada = eliminado.recordset[0].foto;
    if (fotoEliminada && fotoEliminada.includes('/uploads/')) {
      const nombreArchivo = path.basename(fotoEliminada);
      const rutaArchivo = path.join(uploadsDir, nombreArchivo);
      if (fs.existsSync(rutaArchivo)) {
        fs.unlinkSync(rutaArchivo);
      }
    }

    res.json({ message: 'Eliminado' });
  } catch (err) {
    console.error('Error en DELETE /gastos/:id:', err);
    res.status(500).json({ error: 'Error al eliminar gasto' });
  }
});

async function iniciarServidor() {
  try {
    await getPool();
    console.log('Conectado a SQL Server Express (GastoSnapDB)');
    app.listen(3000, '0.0.0.0', () => console.log('Backend GastosSnap en puerto 3000'));
  } catch (err) {
    console.error('Error al conectar con SQL Server Express:', err);
    process.exit(1);
  }
}

iniciarServidor();
'@ | Set-Content -Path .\server.js -Encoding UTF8'