# Gunakan node versi LTS
FROM node:18-slim

# Set working directory
WORKDIR /usr/src/app

# Install dependencies terlebih dahulu
COPY package*.json ./
RUN npm install

# Copy public folder terlebih dahulu
COPY public/ ./public/

# Copy source code aplikasi
COPY . .

# Pastikan direktori /tmp ada dan dapat diakses
RUN mkdir -p /tmp

# Expose port yang digunakan
EXPOSE 8080

# Command untuk menjalankan aplikasi
CMD ["node", "index.js"]
