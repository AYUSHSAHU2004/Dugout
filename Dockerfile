# 1. Build the frontend.
FROM node:24-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2. Build the jar with the frontend inside it.
FROM maven:3.9-eclipse-temurin-25 AS backend
WORKDIR /app
COPY backend/pom.xml ./
RUN mvn -B -ntp dependency:go-offline
COPY backend/src ./src
COPY --from=frontend /app/dist ./src/main/resources/static
# The tests need Docker, so they run in CI and not inside this image build.
RUN mvn -B -ntp package -Dmaven.test.skip=true

# 3. Run the jar as a non-root user.
FROM eclipse-temurin:25-jre-alpine
RUN adduser -D app
USER app
WORKDIR /app
COPY --from=backend /app/target/krikbuzz-live.jar app.jar
EXPOSE 8080
# The container gets 400 MB, or 512 MB if it is the only one (see docker-compose.prod.yml):
# - The heap gets at most half of the memory. Java needs the rest for classes, threads and buffers.
# - Only the quick compiler (C1). The second one costs a lot of CPU at startup and gains little here.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=50 -XX:TieredStopAtLevel=1"
ENTRYPOINT ["java", "-jar", "app.jar"]
