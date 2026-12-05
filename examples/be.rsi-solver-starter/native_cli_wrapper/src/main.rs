use serde_json::Value;
use std::io::{self, Read};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().collect();
    if args.len() != 3 || args[1] != "--seed" {
        return Err("expected --seed INTEGER".into());
    }
    let seed: i64 = args[2].parse()?;
    let mut input = String::new();
    io::stdin().read_to_string(&mut input)?;
    let case: Value = serde_json::from_str(&input)?;
    let machines = case["machines"].as_array().ok_or("missing machines")?;
    let jobs = case["jobs"].as_array().ok_or("missing jobs")?;
    let mut ready = vec![0_u64; machines.len()];
    let mut order: Vec<_> = (0..jobs.len()).collect();
    order.sort_by_key(|&j| std::cmp::Reverse(jobs[j][4].as_u64()));
    let mut answer = Vec::new();
    for j in order {
        let job = &jobs[j];
        let mut candidates = Vec::new();
        for (m, cap) in machines.iter().enumerate() {
            if job[0].as_u64().ok_or("cpu")? <= cap[0].as_u64().ok_or("capacity")?
                && job[1].as_u64().ok_or("ram")? <= cap[1].as_u64().ok_or("capacity")? {
                let tie = (m + seed.rem_euclid(machines.len() as i64) as usize) % machines.len();
                candidates.push((ready[m], tie, m));
            }
        }
        let (start, _, machine) = candidates.into_iter().min().ok_or("no eligible machine")?;
        answer.push([j as u64, machine as u64, start]);
        ready[machine] = start.checked_add(job[2].as_u64().ok_or("duration")?).ok_or("overflow")?;
    }
    answer.sort();
    println!("{}", serde_json::to_string(&answer)?);
    Ok(())
}
