# Build multi-stage avec le wrapper Maven (pas besoin de Maven installé), Java 25 comme ADR-006.
FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN chmod +x mvnw
RUN ./mvnw -q -B dependency:go-offline
COPY src src
# Les tests (dont Testcontainers, qui a besoin de Docker) tournent en CI, pas dans l'image.
RUN ./mvnw -q -B package -DskipTests

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
