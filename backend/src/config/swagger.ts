import swaggerJsdoc from 'swagger-jsdoc';

export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Pak-Labour Shared Platform & Admin API',
      version: '1.0.0',
      description:
        'Shared REST API powering the Pak-Labour Flutter mobile app (/api/v1) and Next.js Admin Dashboard (/api/v1/admin).'
    },
    servers: [
      {
        url: '/api/v1',
        description: 'API v1 base path'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    }
  },
  apis: ['./src/modules/**/*.ts']
});
