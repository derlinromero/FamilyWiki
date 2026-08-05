# syntax=docker/dockerfile:1
FROM node:22-alpine

WORKDIR /app

# Copiar package.json y package-lock.json (si existe)
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar el resto del código fuente
COPY . .

# Exponer el puerto de Vite
EXPOSE 5173

# Comando de inicio: levantar Vite en modo desarrollo y escuchar en 0.0.0.0
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
