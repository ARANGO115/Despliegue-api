import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthModule } from '../src/auth/auth.module';
import { MAIL_TRANSPORTER } from '../src/mail/mail.service';
import { RolEntity } from '../src/rol/entities/rol.entity';
import { UsuarioEntity } from '../src/usuarios/entities/usuario.entity';
import { UsuariosService } from '../src/usuarios/usuarios.service';

describe('POST /api/auth/login', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const usuario = {
    id: 1,
    email: 'ana@example.com',
    password: '',
    activo: true,
    rol: { nombre: 'CLIENTE' },
  };
  const usuarios = {
    findByEmail: jest.fn(),
    findOne: jest.fn(),
  };

  beforeAll(async () => {
    usuario.password = await bcrypt.hash('clave-prueba', 10);
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue({
        get: () => '3600',
        getOrThrow: () => 'test-secret',
      })
      .overrideProvider(getRepositoryToken(UsuarioEntity))
      .useValue({})
      .overrideProvider(getRepositoryToken(RolEntity))
      .useValue({})
      .overrideProvider(UsuariosService)
      .useValue(usuarios)
      .overrideProvider(MAIL_TRANSPORTER)
      .useValue({})
      .compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    jwt = module.get(JwtService);
    await app.init();
  });

  beforeEach(() => {
    usuario.activo = true;
    usuarios.findByEmail.mockResolvedValue(usuario);
    usuarios.findOne.mockResolvedValue(usuario);
  });

  afterAll(async () => {
    await app.close();
  });

  it('emite un token válido durante 3600 segundos y permite acceder al perfil', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: usuario.email, password: 'clave-prueba' })
      .expect(200);
    const body: unknown = response.body;
    if (
      !body ||
      typeof body !== 'object' ||
      !('access_token' in body) ||
      typeof body.access_token !== 'string'
    ) {
      throw new Error('La respuesta no contiene un token');
    }
    const token = body.access_token;
    const payload = await jwt.verifyAsync<{
      sub: number;
      iat: number;
      exp: number;
    }>(token);
    expect(payload.sub).toBe(usuario.id);
    expect(payload.exp - payload.iat).toBe(3600);
    await request(app.getHttpServer())
      .get('/api/auth/perfil')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('rechaza credenciales inválidas, cuentas inactivas y datos inválidos', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: usuario.email, password: 'incorrecta' })
      .expect(401);
    usuario.activo = false;
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: usuario.email, password: 'clave-prueba' })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'no-es-correo' })
      .expect(400);
  });

  it('documenta los campos y las respuestas del login en Swagger', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const schemas = document.components?.schemas;
    expect(schemas?.LoginDto).toMatchObject({
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string', format: 'password', writeOnly: true },
      },
    });
    const schema = schemas?.LoginDto;
    if (!schema || '$ref' in schema) {
      throw new Error('No se encontró el esquema de LoginDto');
    }
    expect(schema.required).toContain('email');
    expect(schema.required).toContain('password');
    expect(
      Object.keys(document.paths['/api/auth/login'].post?.responses ?? {}),
    ).toEqual(expect.arrayContaining(['200', '400', '401']));
  });
});
