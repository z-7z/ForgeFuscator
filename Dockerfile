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

# Install the pinned Luau and Darklua tools used by the backend.
RUN npm run setup

# Expose port
EXPOSE 3000

# Start the server
CMD ["node", "server/http.js"]
