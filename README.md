# GastoSnap

Aplicación móvil y web para el registro y control de gastos personales, desarrollada con **Ionic + Angular**, **Node.js + Express**, **SQL Server Express** y **Capacitor** para despliegue en Android.

## Características principales

- Registro e inicio de sesión de usuarios con contraseñas encriptadas (`bcryptjs`) y autenticación mediante JWT.
- Creación, listado y eliminación de gastos con validaciones de formulario (monto, fecha no futura, categoría y nota).
- Captura o selección de fotografía de recibo (obligatoria para montos mayores o iguales a Q100.00) mediante `@capacitor/camera` y `@ionic/pwa-elements`.
- Persistencia de datos en SQL Server Express (`GastoSnapDB`).

## Tecnologías utilizadas

- **Frontend:** Ionic, Angular, TypeScript, Capacitor
- **Backend:** Node.js, Express, `mssql`, `bcryptjs`, `jsonwebtoken`, `cors`
- **Base de datos:** Microsoft SQL Server Express (`GastoSnapDB`)
- **Móvil:** Android Studio / ADB

## Requisitos previos

- Node.js y npm
- Ionic CLI (`npm install -g @ionic/cli`)
- SQL Server Express y SQL Server Management Studio (SSMS)
- Android Studio (para compilación y pruebas en dispositivo físico o emulador)

## Instalación y ejecución

### 1. Base de datos
1. Abre SQL Server Management Studio (SSMS) y conéctate a tu instancia local (por ejemplo, `localhost\SQLEXPRESS`).
2. Crea la base de datos `GastoSnapDB` y las tablas `dbo.Usuarios` y `dbo.Gastos` ejecutando el script SQL del proyecto.

### 2. Backend
```bash
cd gastosnap-backend
npm install
node server.js
