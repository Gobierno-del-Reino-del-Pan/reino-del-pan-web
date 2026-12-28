# Fase VI · 1. Seguridad

Revisión del 28 de diciembre de 2026: las 213 rutas de la API, los permisos de la base de datos y las sesiones. Los hallazgos van ordenados por gravedad.

## Crítico

### 1. Funciones de la base de datos que cualquiera puede ejecutar
La clave pública de Supabase (`anon`) va dentro de la web, así que la tiene cualquiera. Con ella se pueden llamar 8 funciones `SECURITY DEFINER` que se ejecutan con todos los permisos:

| Función | Qué permite a cualquiera |
|---|---|
| `rotomi_transferir_captura` | Pasar a su nombre la captura de otra persona, sabiendo su ID de Discord y el número de captura. |
| `rotomi_reclamar_objeto_dpi` | Reclamar los objetos diarios del DPI en nombre de otra persona. |
| `emitir_o_renovar_tarjeta` / `consultar_tarjeta` | Emitir o consultar la tarjeta de transporte de otra persona. |
| `padron_reactivar_por_expediente`, `padron_procesar_caducidades` | Lanzar procesos del padrón. |
| `increment_dpi_counter` | Gastar números de DPI. |
| `rls_auto_enable` | Función interna de mantenimiento. |

**Arreglado** (aplicado en producción el 28/12/2026): el bloque A de `sql/033_cerrar_permisos_publicos.sql` les quita el permiso a `anon` y `authenticated`. Los bots y el servidor usan la clave de servicio y siguen funcionando.

### 2. Tablas que cualquiera puede leer o modificar
| Tabla | Problema |
|---|---|
| `antibots` (286 filas) | Cualquiera puede leer, cambiar o borrar las puntuaciones, por ejemplo marcarse como «humano verificado». |
| `masa` | Cualquiera puede leer los hash de contraseña y cambiar o borrar filas. |
| `prestamos` | Cualquiera puede crear, cambiar o borrar préstamos (ahora está vacía). |
| `profiles` (26 perfiles de citas) | Cualquiera puede modificar el perfil de otra persona; la lectura de edad, género y orientación es pública. |

**Arreglado** (aplicado): bloque B de `sql/033`.

## Alto

### 3. Escritura con cualquier cuenta de Supabase Auth
Cualquier cuenta de Supabase Auth (ahora hay 3) puede:
- cambiar el saldo de `gobierno` y de `empresas`;
- editar `entidades` y `entidad_shop`;
- crear y modificar personas del padrón.

Si el registro de cuentas nuevas está abierto en Supabase (Authentication → Sign In / Providers), eso lo puede hacer cualquiera.

**Arreglado** (aplicado): bloque B de `sql/033`. **Comprobar** en el panel que el registro está cerrado.

### 4. `/api/dpi/restore` aceptaba el principio del nombre de usuario
Para recuperar un DPI bastaban su número y las dos primeras letras del usuario de Discord; además «_» hacía de comodín. **Arreglado** en esta PR: ahora exige el nombre exacto.

### 5. Secreto de sesión por defecto
Si faltaba `JWT_SECRET`, el servidor firmaba las sesiones con un texto fijo que está en el propio código. Con él, cualquiera podía fabricarse la sesión de otra persona. **Arreglado** en esta PR: en producción el servidor no arranca sin el secreto, y en local usa uno aleatorio.

## Medio

### 6. Verificación pública del DPI fácil de recorrer
`/api/dpi/verify/:code` y `/api/dpi/verify-discord/:id` enseñan sin sesión el nombre, los apellidos, el género, la fecha de nacimiento y la región de cualquier DPI. Los números de DPI son cortos y consecutivos, así que se pueden recorrer todos.

El QR nuevo de la app (`/api/dpi/qr/...`) ya va firmado y caduca a los 60 s. **Pendiente de decidir:** pasar la verificación antigua al QR firmado, o enseñar menos datos (sin la fecha de nacimiento). Rompería los enlaces que ya circulan por Discord.

### 7. Funciones con `search_path` sin fijar
Hay 20 funciones en ese caso. Es poco grave si no son `SECURITY DEFINER`; se fijará en la parte de datos y migraciones.

## Bien
- **Rutas de la Carpeta, el Registro, Tramitación, la administración y BetPan:** todas exigen sesión.
- **Rutas de staff:** las de multas, Presidencia y gestión comprueban el rol en el servidor.
- **PIN del banco y PIN de firma:**
  - el banco bloquea la cuenta tras 5 fallos y la firma tras 5 fallos;
  - los dos PIN se guardan cifrados con scrypt;
  - la clave de firma se guarda cifrada con el PIN.
- **Sesión:** cookie `httpOnly`, `secure` en producción y `sameSite=lax`. Las peticiones con datos son JSON, así que no se pueden falsificar desde otra web.
- **Subidas:** tienen límite de tamaño y de tipo.
- **Tablas sin políticas:** las otras 164 tablas no tienen políticas, así que solo las puede tocar la clave de servicio.
