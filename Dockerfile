# Use Node.js 20 as base image
FROM node:20-alpine

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install --production=false

# Copy all files
COPY . .

# Build the obfuscator (if needed)
RUN npm run setup 2>/dev/null || true

# Build frontend
RUN cd frontend && npm install && npm run build

# Install production dependencies
RUN npm install --production

# Expose port
EXPOSE 3000

# Start the server
CMD ["npm", "run", "web:start"]
