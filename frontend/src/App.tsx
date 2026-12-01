import { useEffect, useState } from "react";
import "./App.css";

function App() {
  const [memos, setMemos] = useState<string[]>([]);
  useEffect(() => {
    //지금 보면 디폴트 경로 안적혀 있음
    //nginx conf 에서 작업 해놔서 그럼
    fetch("/api/memos")
      .then((r) => r.json())
      .then(setMemos);
  }, []);
  return (
    <>
    <h1> 안녕하세요. </h1>
      <ul>
        {memos.map((m) => (
          <li key={m}>{m}</li>
        ))}
      </ul>
    </>
  );
}

export default App;
