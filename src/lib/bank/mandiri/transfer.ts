export default async function ({
  type,
  data,
}: {
  type: "inhouse" | "intrabank" | "RTGS" | "SKN";
  data: any;
}) {
  if (type === "inhouse") {
  }
  return {
    timestamp: data.timestamp,
  };
}
