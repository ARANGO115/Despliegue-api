import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { UsuarioEntity } from './entities/usuario.entity';
import { UpdateNombreDto } from './dto/update-nombre.dto';
import { UsuariosService } from './usuarios.service';

@Controller('usuarios')
@ApiTags('Usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Patch(':id/nombre')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Actualizar el nombre del usuario autenticado' })
  @ApiResponse({
    status: 200,
    description: 'Nombre actualizado correctamente.',
    schema: {
      example: {
        message: 'Nombre actualizado exitosamente',
        user: { id: 1, nombre: 'Ana Pérez' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Datos o identificador inválidos.' })
  @ApiResponse({ status: 401, description: 'Token ausente o inválido.' })
  @ApiResponse({
    status: 403,
    description: 'El usuario no es propietario de la cuenta.',
  })
  @ApiResponse({ status: 404, description: 'Usuario no encontrado.' })
  updateNombre(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateNombreDto,
    @GetUser() usuario: UsuarioEntity,
  ) {
    return this.usuariosService.updateNombre(id, dto, usuario.id);
  }
}
