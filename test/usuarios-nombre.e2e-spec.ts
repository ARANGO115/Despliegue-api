import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { RolService } from '../src/rol/rol.service';
import { UsuarioEntity } from '../src/usuarios/entities/usuario.entity';
import { UsuariosController } from '../src/usuarios/usuarios.controller';
import { UsuariosService } from '../src/usuarios/usuarios.service';

describe('PATCH /api/usuarios/:id/nombre', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const usuario = {
    id: 1,
    nombre: 'Nombre anterior',
    email: 'ana@example.com',
    activo: true,
    rol: { nombre: 'USER' },
  };
  const repository = {
    findOne: jest.fn(),
    save: jest.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: 'test-secret' }),
      ],
      controllers: [UsuariosController],
      providers: [
        UsuariosService,
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'test-secret' },
        },
        { provide: getRepositoryToken(UsuarioEntity), useValue: repository },
        { provide: RolService, useValue: {} },
      ],
    }).compile();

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
    jest.clearAllMocks();
    repository.findOne.mockImplementation(
      ({ where }: { where: { id: number } }) =>
        Promise.resolve(where.id === usuario.id ? { ...usuario } : null),
    );
    repository.save.mockImplementation((user: UsuarioEntity) =>
      Promise.resolve(user),
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const token = () => jwt.sign({ sub: 1, email: usuario.email });

  it('rechaza solicitudes sin token o con token inválido', async () => {
    await request(app.getHttpServer())
      .patch('/api/usuarios/1/nombre')
      .send({ nombre: 'Nuevo nombre' })
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/usuarios/1/nombre')
      .set('Authorization', 'Bearer invalido')
      .send({ nombre: 'Nuevo nombre' })
      .expect(401);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('impide modificar otra cuenta', async () => {
    await request(app.getHttpServer())
      .patch('/api/usuarios/2/nombre')
      .set('Authorization', `Bearer ${token()}`)
      .send({ nombre: 'Nuevo nombre' })
      .expect(403);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('rechaza cuentas inactivas y un identificador inválido', async () => {
    repository.findOne.mockResolvedValueOnce({ ...usuario, activo: false });
    await request(app.getHttpServer())
      .patch('/api/usuarios/1/nombre')
      .set('Authorization', `Bearer ${token()}`)
      .send({ nombre: 'Nuevo nombre' })
      .expect(401);
    await request(app.getHttpServer())
      .patch('/api/usuarios/abc/nombre')
      .set('Authorization', `Bearer ${token()}`)
      .send({ nombre: 'Nuevo nombre' })
      .expect(400);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('valida el nombre y rechaza campos adicionales', async () => {
    for (const body of [
      {},
      { nombre: '' },
      { nombre: 'a'.repeat(101) },
      { nombre: 'Ana', rolId: 1 },
    ]) {
      await request(app.getHttpServer())
        .patch('/api/usuarios/1/nombre')
        .set('Authorization', `Bearer ${token()}`)
        .send(body)
        .expect(400);
    }
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('actualiza el nombre de la cuenta autenticada', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/usuarios/1/nombre')
      .set('Authorization', `Bearer ${token()}`)
      .send({ nombre: 'Ana Pérez' })
      .expect(200);
    expect(response.body).toEqual({
      message: 'Nombre actualizado exitosamente',
      user: { id: 1, nombre: 'Ana Pérez' },
    });
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, nombre: 'Ana Pérez' }),
    );
  });

  it('documenta la autenticación y las respuestas en Swagger', () => {
    const config = new DocumentBuilder().addBearerAuth({}, 'bearer').build();
    const document = SwaggerModule.createDocument(app, config);
    const operation = document.paths['/api/usuarios/{id}/nombre'].patch;
    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(operation?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '400', '401', '403', '404']),
    );
  });
});
