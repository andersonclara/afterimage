FROM eclipse-temurin:21-jdk AS build
WORKDIR /api
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY src src
RUN sh mvnw -B -DskipTests package
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /api/target/api-*.jar api.jar
USER 10001
ENTRYPOINT ["java","-jar","api.jar"]
